"""A logging filter that keeps secrets out of log lines.

Codes, passwords and tokens must never reach a log file, even by
accident (an exception text, a request that is printed whole). The
filter rewrites the message of every record that passes through a
handler it is attached to. It is attached in ``config/settings/prod.py``
and to the Celery loggers in ``config/celery.py``.
"""

import logging
import re

REDACTED = "[redacted]"

# A pair like ``code=123456`` or ``"password": "x"``.
_KEY_VALUE_PATTERN = re.compile(
    r"""(?ix)
    (\b(?:token|code|password|secret|authorization|refresh|access|api[_-]?key)
    ["']?\s*[:=]\s*["']?)
    [^\s,"'&)}]+
    """
)
_BEARER_PATTERN = re.compile(r"(?i)\bbearer\s+\S+")
# Three dot-separated base64url parts that start like a JWT header.
_JWT_PATTERN = re.compile(r"\beyJ[\w-]+\.[\w-]+\.[\w-]*")
# The token inside the address of the Telegram Bot API.
_TELEGRAM_TOKEN_PATTERN = re.compile(r"\bbot\d+:[\w-]+")


def redact_secrets(text):
    """Return ``text`` with codes, passwords and tokens replaced."""
    text = _BEARER_PATTERN.sub(f"Bearer {REDACTED}", text)
    text = _JWT_PATTERN.sub(REDACTED, text)
    text = _TELEGRAM_TOKEN_PATTERN.sub(f"bot{REDACTED}", text)
    return _KEY_VALUE_PATTERN.sub(rf"\1{REDACTED}", text)


class SecretRedactingFilter(logging.Filter):
    """Rewrite the message of each record; never drop a record."""

    def filter(self, record):
        try:
            message = record.getMessage()
        except (TypeError, ValueError, KeyError):
            # A broken format string: do not risk printing its arguments.
            record.msg = "[unprintable log message]"
            record.args = None
            return True
        record.msg = redact_secrets(message)
        record.args = None
        return True
