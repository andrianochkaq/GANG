import pytest

from core.ai import client
from core.ai.client import (
    AiNotConfiguredError,
    AiResponseError,
    generate_json_from_messages,
)

MESSAGES = [
    {"role": "user", "content": "Що з яєць?"},
    {"role": "assistant", "content": "Омлет?"},
    {"role": "user", "content": "Так"},
]


@pytest.fixture(autouse=True)
def ai_settings(settings, monkeypatch):
    settings.AI_PROVIDER = "openai"
    settings.AI_API_KEY = "test-key"
    settings.AI_CHAT_MODEL = ""
    settings.AI_TIMEOUT_SECONDS = 5
    settings.AI_MAX_RETRIES = 2
    monkeypatch.setattr(client.time, "sleep", lambda _: None)


def ask():
    return generate_json_from_messages(
        feature="chef",
        system_prompt="Ти кухар. Відповідай JSON.",
        messages=MESSAGES,
        user_id=7,
    )


def test_chat_fails_when_not_configured(settings):
    settings.AI_API_KEY = ""

    with pytest.raises(AiNotConfiguredError):
        ask()


def test_openai_chat_request_has_the_system_prompt_and_the_messages(monkeypatch):
    sent = {}

    def post_json(url, headers, body, timeout):
        sent.update(url=url, headers=headers, body=body)
        return {
            "choices": [{"message": {"content": '{"text": "Так"}'}}],
            "usage": {"prompt_tokens": 50, "completion_tokens": 10},
        }

    monkeypatch.setattr(client, "_post_json", post_json)

    assert ask() == {"text": "Так"}

    body = sent["body"]
    assert sent["headers"] == {"Authorization": "Bearer test-key"}
    assert body["model"] == "gpt-4o-mini"
    assert body["response_format"] == {"type": "json_object"}
    assert body["messages"][0] == {
        "role": "system",
        "content": "Ти кухар. Відповідай JSON.",
    }
    assert body["messages"][1:] == MESSAGES


def test_the_chat_model_can_be_set(settings, monkeypatch):
    settings.AI_CHAT_MODEL = "gpt-test"
    sent = {}

    def post_json(url, headers, body, timeout):
        sent.update(body=body)
        return {"choices": [{"message": {"content": "{}"}}]}

    monkeypatch.setattr(client, "_post_json", post_json)

    ask()

    assert sent["body"]["model"] == "gpt-test"


def test_gemini_chat_request_maps_the_assistant_to_model(settings, monkeypatch):
    settings.AI_PROVIDER = "gemini"
    sent = {}

    def post_json(url, headers, body, timeout):
        sent.update(url=url, headers=headers, body=body)
        return {"candidates": [{"content": {"parts": [{"text": '{"text": "Так"}'}]}}]}

    monkeypatch.setattr(client, "_post_json", post_json)

    assert ask() == {"text": "Так"}

    body = sent["body"]
    assert "gemini-2.0-flash:generateContent" in sent["url"]
    assert sent["headers"] == {"x-goog-api-key": "test-key"}
    assert body["system_instruction"] == {
        "parts": [{"text": "Ти кухар. Відповідай JSON."}]
    }
    assert [content["role"] for content in body["contents"]] == [
        "user",
        "model",
        "user",
    ]
    assert body["contents"][1]["parts"] == [{"text": "Омлет?"}]
    assert body["generationConfig"]["responseMimeType"] == "application/json"


def test_chat_usage_is_logged_without_the_key(monkeypatch, caplog):
    answer = {
        "choices": [{"message": {"content": "{}"}}],
        "usage": {"prompt_tokens": 120, "completion_tokens": 30},
    }
    monkeypatch.setattr(client, "_post_json", lambda *args: answer)

    with caplog.at_level("INFO", logger="core.ai.client"):
        ask()

    assert "feature=chef" in caplog.text
    assert "user=7" in caplog.text
    assert "prompt_tokens=120" in caplog.text
    assert "images=0" in caplog.text
    assert "test-key" not in caplog.text


def test_a_chat_answer_that_is_not_json_is_an_error(monkeypatch):
    answer = {"choices": [{"message": {"content": "hello"}}]}
    monkeypatch.setattr(client, "_post_json", lambda *args: answer)

    with pytest.raises(AiResponseError):
        ask()
