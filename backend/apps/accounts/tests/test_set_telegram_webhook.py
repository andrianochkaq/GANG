from io import StringIO

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from apps.accounts.management.commands import set_telegram_webhook
from apps.accounts.telegram_bot import TelegramError

EXPECTED_URL = "https://freecook.example/api/auth/telegram/webhook/"


@pytest.fixture
def telegram_settings(settings):
    settings.TELEGRAM_BOT_TOKEN = "test-token"
    settings.TELEGRAM_WEBHOOK_SECRET = "test-secret"
    settings.FRONTEND_URL = "https://freecook.example/app/"
    return settings


@pytest.fixture
def telegram_calls(monkeypatch):
    calls = []

    def fake_call(method, payload=None):
        calls.append((method, payload))
        if method == "getWebhookInfo":
            return {"url": EXPECTED_URL}
        return True

    monkeypatch.setattr(set_telegram_webhook, "call_telegram_api", fake_call)
    return calls


def test_the_webhook_is_set_to_the_production_url(telegram_settings, telegram_calls):
    output = StringIO()

    call_command("set_telegram_webhook", stdout=output)

    method, payload = telegram_calls[0]
    assert method == "setWebhook"
    assert payload["url"] == EXPECTED_URL
    assert payload["secret_token"] == "test-secret"
    assert payload["allowed_updates"] == ["message", "callback_query"]
    assert EXPECTED_URL in output.getvalue()


def test_nothing_is_called_without_a_bot_token(settings, telegram_calls):
    settings.TELEGRAM_BOT_TOKEN = ""
    output = StringIO()

    call_command("set_telegram_webhook", stdout=output)

    assert telegram_calls == []
    assert "was not set" in output.getvalue()


def test_a_missing_secret_stops_the_deploy(telegram_settings, telegram_calls):
    telegram_settings.TELEGRAM_WEBHOOK_SECRET = ""

    with pytest.raises(CommandError):
        call_command("set_telegram_webhook")

    assert telegram_calls == []


def test_a_telegram_error_stops_the_deploy(telegram_settings, monkeypatch):
    def refuse(method, payload=None):
        raise TelegramError("setWebhook was refused by Telegram.")

    monkeypatch.setattr(set_telegram_webhook, "call_telegram_api", refuse)

    with pytest.raises(CommandError):
        call_command("set_telegram_webhook")


def test_a_different_address_in_telegram_stops_the_deploy(
    telegram_settings, monkeypatch
):
    monkeypatch.setattr(
        set_telegram_webhook,
        "call_telegram_api",
        lambda method, payload=None: {"url": "https://other.example/"},
    )

    with pytest.raises(CommandError):
        call_command("set_telegram_webhook")
