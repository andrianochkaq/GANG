import sys
from importlib import import_module

import pytest
from django.core.exceptions import ImproperlyConfigured

FRONTEND_URL = "https://freecook.example"


@pytest.fixture
def prod_environment(monkeypatch):
    monkeypatch.setenv("DJANGO_SECRET_KEY", "production-secret-key")
    monkeypatch.setenv("JWT_SECRET_KEY", "production-jwt-key")
    monkeypatch.setenv("FRONTEND_URL", FRONTEND_URL)
    monkeypatch.setenv("DJANGO_ALLOWED_HOSTS", "freecook.example")
    monkeypatch.delenv("CORS_ALLOWED_ORIGINS", raising=False)
    monkeypatch.delitem(sys.modules, "config.settings.prod", raising=False)
    return monkeypatch


def load_prod_settings():
    return import_module("config.settings.prod")


def test_cookies_are_secure_and_hidden_from_scripts(prod_environment):
    prod_settings = load_prod_settings()

    assert prod_settings.SESSION_COOKIE_SECURE is True
    assert prod_settings.SESSION_COOKIE_HTTPONLY is True
    assert prod_settings.CSRF_COOKIE_SECURE is True
    assert prod_settings.CSRF_COOKIE_HTTPONLY is True


def test_browsers_are_told_to_use_https_for_a_year(prod_environment):
    prod_settings = load_prod_settings()

    assert prod_settings.SECURE_HSTS_SECONDS == 31536000
    assert prod_settings.SECURE_HSTS_INCLUDE_SUBDOMAINS is True
    assert prod_settings.SECURE_CONTENT_TYPE_NOSNIFF is True
    assert prod_settings.X_FRAME_OPTIONS == "DENY"


def test_only_the_frontend_may_call_the_api(prod_environment):
    prod_environment.setenv("CORS_ALLOWED_ORIGINS", "https://evil.example")
    prod_environment.setenv("FRONTEND_URL", "https://freecook.example/app/")

    prod_settings = load_prod_settings()

    assert prod_settings.CORS_ALLOWED_ORIGINS == [FRONTEND_URL]
    assert prod_settings.CORS_ALLOW_ALL_ORIGINS is False


def test_the_frontend_must_be_served_over_https(prod_environment):
    prod_environment.setenv("FRONTEND_URL", "http://freecook.example")

    with pytest.raises(ImproperlyConfigured):
        load_prod_settings()


def test_the_content_security_policy_middleware_is_on(prod_environment):
    prod_settings = load_prod_settings()

    assert prod_settings.MIDDLEWARE[-1] == (
        "core.middleware.ContentSecurityPolicyMiddleware"
    )
    assert "django.middleware.security.SecurityMiddleware" in prod_settings.MIDDLEWARE


def test_the_console_sms_backend_is_refused(prod_environment):
    prod_environment.setattr(
        "config.settings.base.SMS_BACKEND", "core.sms.ConsoleSmsBackend"
    )

    with pytest.raises(ImproperlyConfigured):
        load_prod_settings()


def test_the_production_log_redacts_secrets(prod_environment):
    prod_settings = load_prod_settings()

    log_filter = prod_settings.LOGGING["filters"]["redact_secrets"]["()"]
    handler = prod_settings.LOGGING["handlers"]["console"]
    assert log_filter == "core.log_filters.SecretRedactingFilter"
    assert handler["filters"] == ["redact_secrets"]


def test_sentry_is_not_started_without_a_dsn(prod_environment):
    started = []
    prod_environment.delenv("SENTRY_DSN_BACKEND", raising=False)
    prod_environment.setattr(
        "core.monitoring.init_sentry", lambda *args: started.append(args)
    )

    prod_settings = load_prod_settings()

    assert prod_settings.SENTRY_DSN_BACKEND == ""
    assert started == [("", "")]


def test_sentry_gets_the_dsn_and_the_release_tag(prod_environment):
    started = []
    prod_environment.setenv("SENTRY_DSN_BACKEND", "https://key@sentry.example/1")
    prod_environment.setenv("SENTRY_RELEASE", "v1.0.0")
    prod_environment.setattr(
        "core.monitoring.init_sentry", lambda *args: started.append(args)
    )

    load_prod_settings()

    assert started == [("https://key@sentry.example/1", "v1.0.0")]
