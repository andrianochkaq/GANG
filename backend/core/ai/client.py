"""One client for the LLM provider.

Features (receipt recognition now, the AI Chef later) call this module and
never the provider. The provider is a settings choice, ``AI_PROVIDER``
(``openai`` or ``gemini``); switching it does not change a caller.

What the client does for every call:

- sends the request with a timeout (``AI_TIMEOUT_SECONDS``);
- retries a network error, a 429 and a 5xx answer with a growing pause, at
  most ``AI_MAX_RETRIES`` times;
- logs the provider, model, feature, user and the token usage, so cost can
  be checked per feature (the API key is never logged);
- returns the model's answer as a JSON object, or raises ``AiError``.

Two kinds of call exist: ``generate_json_from_image`` (receipts) and
``generate_json_from_messages`` (a chat, the AI Chef).

Prompts live in ``core/ai/prompts/<name>.md`` (see ``load_prompt``).
"""

import base64
import json
import logging
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import NamedTuple

from django.conf import settings

logger = logging.getLogger(__name__)

PROMPTS_DIR = Path(__file__).resolve().parent / "prompts"
BACKOFF_SECONDS = 1.0
RETRYABLE_STATUS_CODES = frozenset({429, 500, 502, 503, 504})
DEFAULT_TIMEOUT_SECONDS = 60
DEFAULT_MAX_RETRIES = 2
DEFAULT_VISION_MODELS = {
    "openai": "gpt-4o-mini",
    "gemini": "gemini-2.0-flash",
}
DEFAULT_CHAT_MODELS = DEFAULT_VISION_MODELS
CHAT_TEMPERATURE = 0.7

OPENAI_URL = "https://api.openai.com/v1/chat/completions"
GEMINI_URL = (
    "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
)


class AiError(Exception):
    """Something went wrong while asking the model."""


class AiNotConfiguredError(AiError):
    """No usable provider or API key is set."""


class AiUnsupportedImageError(AiError):
    """The provider cannot read this image type."""


class AiRequestError(AiError):
    """The provider did not answer, even after the retries."""


class AiResponseError(AiError):
    """The provider answered, but not with a JSON object."""


class _RetryableRequestError(AiError):
    """A failure that is worth one more try."""


class AiUsage(NamedTuple):
    """Tokens one call used, as the provider reported them."""

    prompt_tokens: int
    completion_tokens: int


class _Provider(NamedTuple):
    image_types: frozenset
    build_request: object
    build_chat_request: object
    parse_response: object


def load_prompt(name):
    """Return the text of ``core/ai/prompts/<name>.md``."""
    return (PROMPTS_DIR / f"{name}.md").read_text(encoding="utf-8")


def is_ai_configured():
    """Tell whether a provider and an API key are set."""
    has_key = bool(getattr(settings, "AI_API_KEY", ""))
    return has_key and getattr(settings, "AI_PROVIDER", "") in PROVIDERS


def generate_json_from_image(
    *, feature, prompt, image_bytes, content_type, user_id=None
):
    """Ask the vision model about one image and return its JSON answer.

    ``feature`` names the caller in the usage log (for example ``receipt``).
    """
    if not is_ai_configured():
        raise AiNotConfiguredError("Set AI_PROVIDER and AI_API_KEY.")
    provider_name = settings.AI_PROVIDER
    provider = PROVIDERS[provider_name]
    if content_type not in provider.image_types:
        raise AiUnsupportedImageError(f"{provider_name} cannot read {content_type}.")
    default_model = DEFAULT_VISION_MODELS[provider_name]
    model = getattr(settings, "AI_VISION_MODEL", "") or default_model
    url, headers, body = provider.build_request(
        model, settings.AI_API_KEY, prompt, image_bytes, content_type
    )
    payload = _post_with_retries(url, headers, body)
    text, usage = provider.parse_response(payload)
    _log_usage(feature, user_id, provider_name, model, usage, images=1)
    return _parse_json_object(text)


def generate_json_from_messages(*, feature, system_prompt, messages, user_id=None):
    """Continue a chat and return the model's JSON answer.

    ``messages`` is a list of ``{"role": "user" | "assistant", "content": text}``
    in the order they were said; the last one is the new message.
    ``feature`` names the caller in the usage log (for example ``chef``).
    """
    if not is_ai_configured():
        raise AiNotConfiguredError("Set AI_PROVIDER and AI_API_KEY.")
    provider_name = settings.AI_PROVIDER
    provider = PROVIDERS[provider_name]
    default_model = DEFAULT_CHAT_MODELS[provider_name]
    model = getattr(settings, "AI_CHAT_MODEL", "") or default_model
    url, headers, body = provider.build_chat_request(
        model, settings.AI_API_KEY, system_prompt, messages
    )
    payload = _post_with_retries(url, headers, body)
    text, usage = provider.parse_response(payload)
    _log_usage(feature, user_id, provider_name, model, usage, images=0)
    return _parse_json_object(text)


def post_to_provider(url, headers, body):
    """Send one request to the provider with the client's timeout and retries.

    For modules of ``core/ai`` that talk to other endpoints of the provider
    (images); the answer is the provider's JSON, unchanged.
    """
    return _post_with_retries(url, headers, body)


def _log_usage(feature, user_id, provider_name, model, usage, images):
    logger.info(
        "AI call: feature=%s user=%s provider=%s model=%s "
        "prompt_tokens=%s completion_tokens=%s images=%s",
        feature,
        user_id,
        provider_name,
        model,
        usage.prompt_tokens,
        usage.completion_tokens,
        images,
    )


def _post_with_retries(url, headers, body):
    timeout = getattr(settings, "AI_TIMEOUT_SECONDS", DEFAULT_TIMEOUT_SECONDS)
    retries = max(0, int(getattr(settings, "AI_MAX_RETRIES", DEFAULT_MAX_RETRIES)))
    last_error = None
    for attempt in range(retries + 1):
        try:
            return _post_json(url, headers, body, timeout)
        except _RetryableRequestError as error:
            last_error = error
            if attempt < retries:
                time.sleep(BACKOFF_SECONDS * 2**attempt)
    message = f"The AI provider did not answer: {last_error}"
    raise AiRequestError(message) from last_error


def _post_json(url, headers, body, timeout):
    request = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={**headers, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        message = f"HTTP {error.code}"
        if error.code in RETRYABLE_STATUS_CODES:
            raise _RetryableRequestError(message) from error
        raise AiRequestError(message) from error
    except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
        raise _RetryableRequestError(type(error).__name__) from error
    except ValueError as error:
        raise AiResponseError("The provider did not send JSON.") from error


def _parse_json_object(text):
    """Turn the model's text into a dict; tolerate a Markdown code fence."""
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[-1].removesuffix("```").strip()
    try:
        data = json.loads(text)
    except ValueError as error:
        raise AiResponseError("The model did not answer with JSON.") from error
    if not isinstance(data, dict):
        raise AiResponseError("The model did not answer with a JSON object.")
    return data


def _encode_image(image_bytes):
    return base64.b64encode(image_bytes).decode("ascii")


def _build_openai_request(model, api_key, prompt, image_bytes, content_type):
    image_url = f"data:{content_type};base64,{_encode_image(image_bytes)}"
    body = {
        "model": model,
        "temperature": 0,
        "response_format": {"type": "json_object"},
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt},
                    {"type": "image_url", "image_url": {"url": image_url}},
                ],
            }
        ],
    }
    return OPENAI_URL, {"Authorization": f"Bearer {api_key}"}, body


def _build_openai_chat_request(model, api_key, system_prompt, messages):
    body = {
        "model": model,
        "temperature": CHAT_TEMPERATURE,
        "response_format": {"type": "json_object"},
        "messages": [{"role": "system", "content": system_prompt}, *messages],
    }
    return OPENAI_URL, {"Authorization": f"Bearer {api_key}"}, body


def _parse_openai_response(payload):
    try:
        text = payload["choices"][0]["message"]["content"]
        usage = payload.get("usage") or {}
        tokens = AiUsage(
            usage.get("prompt_tokens", 0), usage.get("completion_tokens", 0)
        )
    except (KeyError, IndexError, TypeError, AttributeError) as error:
        raise AiResponseError("Unexpected answer of the provider.") from error
    if not isinstance(text, str):
        raise AiResponseError("The model gave no text.")
    return text, tokens


def _build_gemini_request(model, api_key, prompt, image_bytes, content_type):
    body = {
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"text": prompt},
                    {
                        "inline_data": {
                            "mime_type": content_type,
                            "data": _encode_image(image_bytes),
                        }
                    },
                ],
            }
        ],
        "generationConfig": {
            "temperature": 0,
            "responseMimeType": "application/json",
        },
    }
    return GEMINI_URL.format(model=model), {"x-goog-api-key": api_key}, body


def _build_gemini_chat_request(model, api_key, system_prompt, messages):
    roles = {"user": "user", "assistant": "model"}
    body = {
        "system_instruction": {"parts": [{"text": system_prompt}]},
        "contents": [
            {"role": roles[message["role"]], "parts": [{"text": message["content"]}]}
            for message in messages
        ],
        "generationConfig": {
            "temperature": CHAT_TEMPERATURE,
            "responseMimeType": "application/json",
        },
    }
    return GEMINI_URL.format(model=model), {"x-goog-api-key": api_key}, body


def _parse_gemini_response(payload):
    try:
        parts = payload["candidates"][0]["content"]["parts"]
        text = "".join(part.get("text", "") for part in parts)
        usage = payload.get("usageMetadata") or {}
        tokens = AiUsage(
            usage.get("promptTokenCount", 0), usage.get("candidatesTokenCount", 0)
        )
    except (KeyError, IndexError, TypeError, AttributeError) as error:
        raise AiResponseError("Unexpected answer of the provider.") from error
    if not text:
        raise AiResponseError("The model gave no text.")
    return text, tokens


PROVIDERS = {
    "openai": _Provider(
        image_types=frozenset({"image/jpeg", "image/png"}),
        build_request=_build_openai_request,
        build_chat_request=_build_openai_chat_request,
        parse_response=_parse_openai_response,
    ),
    "gemini": _Provider(
        image_types=frozenset({"image/jpeg", "image/png", "image/heic"}),
        build_request=_build_gemini_request,
        build_chat_request=_build_gemini_chat_request,
        parse_response=_parse_gemini_response,
    ),
}
