"""Pictures from the image model of the provider.

Like ``core/ai/client.py`` this module hides the provider (``AI_PROVIDER``,
``openai`` or ``gemini``) from its callers, and it uses the same timeout,
retries and errors. ``generate_image`` returns the picture's bytes; the
caller decides where to keep them.
"""

import base64
import binascii
import logging
from typing import NamedTuple

from django.conf import settings

from .client import (
    AiNotConfiguredError,
    AiResponseError,
    is_ai_configured,
    load_prompt,
    post_to_provider,
)

logger = logging.getLogger(__name__)

DEFAULT_IMAGE_MODELS = {
    "openai": "gpt-image-1",
    "gemini": "imagen-3.0-generate-002",
}
OPENAI_IMAGES_URL = "https://api.openai.com/v1/images/generations"
GEMINI_IMAGES_URL = (
    "https://generativelanguage.googleapis.com/v1beta/models/{model}:predict"
)
IMAGE_SIZE = "1024x1024"
# The cheapest quality is enough for a thumbnail of a dish.
OPENAI_IMAGE_QUALITY = "low"
MAX_PROMPT_INGREDIENTS = 8

_PNG_START = b"\x89PNG\r\n\x1a\n"
_JPEG_START = b"\xff\xd8\xff"


class GeneratedImage(NamedTuple):
    """One finished picture."""

    data: bytes
    content_type: str
    extension: str


def build_recipe_photo_prompt(title, ingredient_names):
    """Fill ``prompts/recipe_photo.md`` with the dish and its main ingredients."""
    names = [name for name in ingredient_names if name][:MAX_PROMPT_INGREDIENTS]
    return (
        load_prompt("recipe_photo")
        .replace("{title}", title)
        .replace("{ingredients}", ", ".join(names) or title)
        .strip()
    )


def generate_image(*, feature, prompt, user_id=None):
    """Draw one picture for ``prompt`` and return it as ``GeneratedImage``.

    ``feature`` names the caller in the usage log (for example
    ``recipe_photo``). Raises ``AiError`` or a subclass when it fails.
    """
    if not is_ai_configured():
        raise AiNotConfiguredError("Set AI_PROVIDER and AI_API_KEY.")
    provider_name = settings.AI_PROVIDER
    default_model = DEFAULT_IMAGE_MODELS[provider_name]
    model = getattr(settings, "AI_IMAGE_MODEL", "") or default_model
    build_request, read_image = _IMAGE_PROVIDERS[provider_name]
    url, headers, body = build_request(model, settings.AI_API_KEY, prompt)
    payload = post_to_provider(url, headers, body)
    image = _check_image(read_image(payload))
    logger.info(
        "AI call: feature=%s user=%s provider=%s model=%s images=1",
        feature,
        user_id,
        provider_name,
        model,
    )
    return image


def _check_image(data):
    if data.startswith(_PNG_START):
        return GeneratedImage(data, "image/png", ".png")
    if data.startswith(_JPEG_START):
        return GeneratedImage(data, "image/jpeg", ".jpg")
    raise AiResponseError("The provider did not send a PNG or JPEG picture.")


def _decode_image(text):
    try:
        return base64.b64decode(text, validate=True)
    except (binascii.Error, TypeError, ValueError) as error:
        raise AiResponseError("The picture is not valid base64.") from error


def _build_openai_request(model, api_key, prompt):
    body = {
        "model": model,
        "prompt": prompt,
        "size": IMAGE_SIZE,
        "quality": OPENAI_IMAGE_QUALITY,
        "n": 1,
    }
    return OPENAI_IMAGES_URL, {"Authorization": f"Bearer {api_key}"}, body


def _read_openai_image(payload):
    try:
        text = payload["data"][0]["b64_json"]
    except (KeyError, IndexError, TypeError) as error:
        raise AiResponseError("Unexpected answer of the provider.") from error
    return _decode_image(text)


def _build_gemini_request(model, api_key, prompt):
    body = {
        "instances": [{"prompt": prompt}],
        "parameters": {"sampleCount": 1, "aspectRatio": "1:1"},
    }
    return GEMINI_IMAGES_URL.format(model=model), {"x-goog-api-key": api_key}, body


def _read_gemini_image(payload):
    try:
        text = payload["predictions"][0]["bytesBase64Encoded"]
    except (KeyError, IndexError, TypeError) as error:
        raise AiResponseError("Unexpected answer of the provider.") from error
    return _decode_image(text)


_IMAGE_PROVIDERS = {
    "openai": (_build_openai_request, _read_openai_image),
    "gemini": (_build_gemini_request, _read_gemini_image),
}
