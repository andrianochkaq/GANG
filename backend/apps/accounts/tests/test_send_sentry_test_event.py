from io import StringIO

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from apps.accounts.management.commands import send_sentry_test_event


@pytest.fixture
def sentry_calls(monkeypatch):
    calls = []
    monkeypatch.setattr(
        send_sentry_test_event.sentry_sdk,
        "capture_exception",
        lambda error: calls.append(error) or "event-1",
    )
    monkeypatch.setattr(
        send_sentry_test_event.sentry_sdk, "flush", lambda timeout=None: None
    )
    return calls


def test_the_command_refuses_to_run_without_a_dsn(settings, sentry_calls):
    settings.SENTRY_DSN_BACKEND = ""

    with pytest.raises(CommandError):
        call_command("send_sentry_test_event")

    assert sentry_calls == []


def test_the_command_sends_one_test_error(settings, sentry_calls):
    settings.SENTRY_DSN_BACKEND = "https://key@sentry.example/1"
    output = StringIO()

    call_command("send_sentry_test_event", stdout=output)

    assert len(sentry_calls) == 1
    assert isinstance(sentry_calls[0], send_sentry_test_event.SentryTestError)
    assert "event-1" in output.getvalue()
