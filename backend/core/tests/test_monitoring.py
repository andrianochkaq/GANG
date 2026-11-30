import pytest

from core import monitoring

DSN = "https://key@sentry.example/1"


@pytest.fixture
def init_calls(monkeypatch):
    calls = []
    monkeypatch.setattr(monitoring.sentry_sdk, "init", lambda **kw: calls.append(kw))
    return calls


def test_sentry_stays_off_without_a_dsn(init_calls):
    is_started = monitoring.init_sentry("", "v1.0.0")

    assert is_started is False
    assert init_calls == []


def test_sentry_starts_with_the_release_and_no_personal_data(init_calls):
    is_started = monitoring.init_sentry(DSN, "v1.0.0")

    assert is_started is True
    assert init_calls[0]["dsn"] == DSN
    assert init_calls[0]["release"] == "v1.0.0"
    assert init_calls[0]["environment"] == "production"
    assert init_calls[0]["send_default_pii"] is False
    assert init_calls[0]["before_send"] is monitoring.remove_request_body


def test_an_empty_release_is_not_sent(init_calls):
    monitoring.init_sentry(DSN, "")

    assert init_calls[0]["release"] is None


def test_the_request_body_is_filtered_out_of_an_event():
    event = {"request": {"url": "/api/auth/email-login/", "data": {"code": "1"}}}

    result = monitoring.remove_request_body(event, {})

    assert result["request"]["data"] == "[Filtered]"
    assert result["request"]["url"] == "/api/auth/email-login/"


def test_an_event_without_a_request_passes_unchanged():
    event = {"message": "Something broke"}

    assert monitoring.remove_request_body(event, {}) == event
