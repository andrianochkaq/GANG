import io
import json
import urllib.error

import pytest

from core.ai import client
from core.ai.client import (
    AiNotConfiguredError,
    AiRequestError,
    AiResponseError,
    AiUnsupportedImageError,
    generate_json_from_image,
    is_ai_configured,
    load_prompt,
)

IMAGE = b"\xff\xd8\xff-photo"


@pytest.fixture(autouse=True)
def ai_settings(settings, monkeypatch):
    settings.AI_PROVIDER = "openai"
    settings.AI_API_KEY = "test-key"
    settings.AI_VISION_MODEL = ""
    settings.AI_TIMEOUT_SECONDS = 5
    settings.AI_MAX_RETRIES = 2
    monkeypatch.setattr(client.time, "sleep", lambda _: None)


def openai_answer(text):
    return {
        "choices": [{"message": {"content": text}}],
        "usage": {"prompt_tokens": 120, "completion_tokens": 30},
    }


def gemini_answer(text):
    return {
        "candidates": [{"content": {"parts": [{"text": text}]}}],
        "usageMetadata": {"promptTokenCount": 200, "candidatesTokenCount": 40},
    }


def ask(content_type="image/jpeg"):
    return generate_json_from_image(
        feature="receipt",
        prompt="Read it.",
        image_bytes=IMAGE,
        content_type=content_type,
        user_id=7,
    )


def test_is_ai_configured_needs_a_known_provider_and_a_key(settings):
    assert is_ai_configured()
    settings.AI_API_KEY = ""
    assert not is_ai_configured()
    settings.AI_API_KEY = "test-key"
    settings.AI_PROVIDER = "unknown"
    assert not is_ai_configured()


def test_generate_json_fails_when_not_configured(settings):
    settings.AI_API_KEY = ""

    with pytest.raises(AiNotConfiguredError):
        ask()


def test_openai_request_carries_the_prompt_and_the_image(monkeypatch):
    sent = {}

    def post_json(url, headers, body, timeout):
        sent.update(url=url, headers=headers, body=body, timeout=timeout)
        return openai_answer('{"lines": []}')

    monkeypatch.setattr(client, "_post_json", post_json)

    assert ask() == {"lines": []}

    assert sent["url"] == client.OPENAI_URL
    assert sent["headers"] == {"Authorization": "Bearer test-key"}
    assert sent["timeout"] == 5
    assert sent["body"]["model"] == client.DEFAULT_VISION_MODELS["openai"]
    content = sent["body"]["messages"][0]["content"]
    assert content[0] == {"type": "text", "text": "Read it."}
    assert content[1]["image_url"]["url"].startswith("data:image/jpeg;base64,")


def test_gemini_request_and_answer(settings, monkeypatch):
    settings.AI_PROVIDER = "gemini"
    settings.AI_VISION_MODEL = "gemini-test"
    sent = {}

    def post_json(url, headers, body, timeout):
        sent.update(url=url, headers=headers, body=body)
        return gemini_answer('{"lines": [1]}')

    monkeypatch.setattr(client, "_post_json", post_json)

    assert ask("image/heic") == {"lines": [1]}

    assert "gemini-test:generateContent" in sent["url"]
    assert sent["headers"] == {"x-goog-api-key": "test-key"}
    image_part = sent["body"]["contents"][0]["parts"][1]["inline_data"]
    assert image_part["mime_type"] == "image/heic"


def test_openai_cannot_read_heic():
    with pytest.raises(AiUnsupportedImageError):
        ask("image/heic")


def test_usage_is_logged_without_the_key(monkeypatch, caplog):
    monkeypatch.setattr(
        client, "_post_json", lambda *args: openai_answer('{"lines": []}')
    )

    with caplog.at_level("INFO", logger="core.ai.client"):
        ask()

    assert "feature=receipt" in caplog.text
    assert "user=7" in caplog.text
    assert "prompt_tokens=120" in caplog.text
    assert "completion_tokens=30" in caplog.text
    assert "test-key" not in caplog.text


def test_a_json_code_fence_is_tolerated(monkeypatch):
    text = '```json\n{"lines": []}\n```'
    monkeypatch.setattr(client, "_post_json", lambda *args: openai_answer(text))

    assert ask() == {"lines": []}


@pytest.mark.parametrize("text", ["not json", "[1, 2]", ""])
def test_an_answer_that_is_not_a_json_object_is_an_error(monkeypatch, text):
    monkeypatch.setattr(client, "_post_json", lambda *args: openai_answer(text))

    with pytest.raises(AiResponseError):
        ask()


def test_an_unexpected_provider_payload_is_an_error(monkeypatch):
    monkeypatch.setattr(client, "_post_json", lambda *args: {"choices": []})

    with pytest.raises(AiResponseError):
        ask()


def test_a_failed_try_is_repeated_with_a_growing_pause(monkeypatch):
    calls = []
    pauses = []

    def post_json(*args):
        calls.append(1)
        if len(calls) < 3:
            raise client._RetryableRequestError("HTTP 503")
        return openai_answer('{"lines": []}')

    monkeypatch.setattr(client, "_post_json", post_json)
    monkeypatch.setattr(client.time, "sleep", pauses.append)

    assert ask() == {"lines": []}

    assert len(calls) == 3
    assert pauses == [1.0, 2.0]


def test_the_provider_failing_every_time_raises_after_the_retries(monkeypatch):
    calls = []

    def post_json(*args):
        calls.append(1)
        raise client._RetryableRequestError("HTTP 503")

    monkeypatch.setattr(client, "_post_json", post_json)

    with pytest.raises(AiRequestError):
        ask()

    assert len(calls) == 3


def test_a_request_error_that_is_final_is_not_repeated(monkeypatch):
    calls = []

    def post_json(*args):
        calls.append(1)
        raise AiRequestError("HTTP 401")

    monkeypatch.setattr(client, "_post_json", post_json)

    with pytest.raises(AiRequestError):
        ask()

    assert len(calls) == 1


def test_post_json_marks_429_and_5xx_as_worth_repeating(monkeypatch):
    def urlopen(request, timeout):
        raise urllib.error.HTTPError(request.full_url, 429, "slow", {}, None)

    monkeypatch.setattr(client.urllib.request, "urlopen", urlopen)

    with pytest.raises(client._RetryableRequestError):
        client._post_json("https://example.com", {}, {}, 5)


def test_post_json_does_not_repeat_other_http_errors(monkeypatch):
    def urlopen(request, timeout):
        raise urllib.error.HTTPError(request.full_url, 401, "no", {}, None)

    monkeypatch.setattr(client.urllib.request, "urlopen", urlopen)

    with pytest.raises(AiRequestError):
        client._post_json("https://example.com", {}, {}, 5)


def test_post_json_marks_a_timeout_as_worth_repeating(monkeypatch):
    def urlopen(request, timeout):
        raise TimeoutError

    monkeypatch.setattr(client.urllib.request, "urlopen", urlopen)

    with pytest.raises(client._RetryableRequestError):
        client._post_json("https://example.com", {}, {}, 5)


def test_post_json_reads_a_json_answer(monkeypatch):
    seen = {}

    def urlopen(request, timeout):
        seen["body"] = json.loads(request.data)
        seen["content_type"] = request.get_header("Content-type")
        return io.BytesIO(b'{"ok": true}')

    monkeypatch.setattr(client.urllib.request, "urlopen", urlopen)

    assert client._post_json("https://example.com", {}, {"a": 1}, 5) == {"ok": True}
    assert seen == {"body": {"a": 1}, "content_type": "application/json"}


def test_post_json_rejects_an_answer_that_is_not_json(monkeypatch):
    monkeypatch.setattr(
        client.urllib.request, "urlopen", lambda request, timeout: io.BytesIO(b"<html>")
    )

    with pytest.raises(AiResponseError):
        client._post_json("https://example.com", {}, {}, 5)


def test_load_prompt_reads_the_receipt_prompt():
    prompt = load_prompt("receipt")

    assert "[[categories]]" in prompt
    assert '"is_receipt"' in prompt
