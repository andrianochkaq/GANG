import pytest
from django.core.cache import cache
from rest_framework.test import APIClient
from rest_framework.throttling import SimpleRateThrottle

pytestmark = pytest.mark.django_db

LOGIN_URL = "/api/auth/email-login/"


@pytest.fixture(autouse=True)
def isolated_cache(settings):
    settings.CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "LOCATION": "login-throttle-tests",
        },
    }
    cache.clear()


def log_in(email, ip_address="203.0.113.5"):
    body = {"email": email, "password": "wrong-password-here"}
    return APIClient().post(LOGIN_URL, body, format="json", REMOTE_ADDR=ip_address)


def test_one_email_is_limited_even_from_many_addresses(monkeypatch):
    monkeypatch.setitem(SimpleRateThrottle.THROTTLE_RATES, "login_target", "3/hour")

    statuses = [
        log_in("anna@example.com", f"203.0.113.{number}").status_code
        for number in range(5)
    ]

    assert statuses == [401, 401, 401, 429, 429]


def test_one_address_is_limited_for_many_emails(monkeypatch):
    monkeypatch.setitem(SimpleRateThrottle.THROTTLE_RATES, "login_ip", "3/hour")

    statuses = [log_in(f"user{number}@example.com").status_code for number in range(5)]

    assert statuses == [401, 401, 401, 429, 429]


def test_the_answer_says_when_to_come_back(monkeypatch):
    monkeypatch.setitem(SimpleRateThrottle.THROTTLE_RATES, "login_target", "1/hour")
    log_in("anna@example.com")

    response = log_in("anna@example.com")

    assert response.status_code == 429
    assert int(response["Retry-After"]) > 0


def test_the_default_limits_are_set(settings):
    rates = settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]

    assert rates["login_ip"] == "30/hour"
    assert rates["login_target"] == "10/hour"
    assert rates["receipt_upload"] == "30/hour"
