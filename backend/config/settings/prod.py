"""Production settings. Every secret must come from the environment."""

import os
from urllib.parse import urlsplit

from django.core.exceptions import ImproperlyConfigured

from core.monitoring import init_sentry

from .base import *  # noqa: F403
from .base import MIDDLEWARE, SIMPLE_JWT, SMS_BACKEND, read_env_list, require_env

DEBUG = False

SECRET_KEY = require_env("DJANGO_SECRET_KEY")

FRONTEND_URL = require_env("FRONTEND_URL")

ALLOWED_HOSTS = read_env_list("DJANGO_ALLOWED_HOSTS", [])
if not ALLOWED_HOSTS:
    require_env("DJANGO_ALLOWED_HOSTS")

SIMPLE_JWT = {
    **SIMPLE_JWT,
    "SIGNING_KEY": require_env("JWT_SECRET_KEY"),
}

# The site is served over HTTPS only (the proxy in front sets the header).
_frontend = urlsplit(FRONTEND_URL)
if _frontend.scheme != "https" or not _frontend.netloc:
    raise ImproperlyConfigured("FRONTEND_URL must be an https address.")

# Only the frontend may call the API from a browser.
CORS_ALLOWED_ORIGINS = [f"{_frontend.scheme}://{_frontend.netloc}"]
CORS_ALLOW_ALL_ORIGINS = False
CORS_ALLOW_CREDENTIALS = False

# A text message with a code is printed by the console backend: never in
# production, where the log is kept and read by other people.
if SMS_BACKEND.endswith("ConsoleSmsBackend"):
    raise ImproperlyConfigured("SMS_BACKEND must be a real provider, not the console.")

SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SESSION_COOKIE_SECURE = True
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SECURE = True
CSRF_COOKIE_HTTPONLY = True
CSRF_COOKIE_SAMESITE = "Lax"

# Browsers remember for a year that the site is HTTPS only.
SECURE_HSTS_SECONDS = 365 * 24 * 60 * 60
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = False
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"

# The admin answers only to these addresses or networks (comma separated).
# Empty means nobody: set it before you need the admin.
ADMIN_ALLOWED_IPS = read_env_list("ADMIN_ALLOWED_IPS", [])

MIDDLEWARE = [
    "core.admin_access.AdminAllowedAddressMiddleware",
    *MIDDLEWARE,
    "core.middleware.ContentSecurityPolicyMiddleware",
]

# Codes, passwords and tokens never reach the log, even by accident.
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {
        "redact_secrets": {"()": "core.log_filters.SecretRedactingFilter"},
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "filters": ["redact_secrets"],
        },
    },
    "root": {"handlers": ["console"], "level": "INFO"},
}

# Errors of the API, Celery and the admin go to Sentry. Without a DSN nothing
# is sent. The release is the git tag the images were built from.
SENTRY_DSN_BACKEND = os.environ.get("SENTRY_DSN_BACKEND", "")
SENTRY_RELEASE = os.environ.get("SENTRY_RELEASE", "")
init_sentry(SENTRY_DSN_BACKEND, SENTRY_RELEASE)
