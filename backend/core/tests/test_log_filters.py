import logging

import pytest

from core.log_filters import REDACTED, SecretRedactingFilter, redact_secrets

JWT = "eyJhbGciOiJIUzI1NiJ9.eyJ1c2VyX2lkIjoxfQ.c2lnbmF0dXJl"


@pytest.mark.parametrize(
    "text",
    [
        "code=123456",
        'password: "correct-horse-battery"',
        "token=abc123def",
        f"refresh={JWT}",
        "Authorization: Bearer abc.def.ghi",
        f"got {JWT} from a client",
        "https://api.telegram.org/bot123456:ABC-def_GHI/sendMessage",
    ],
)
def test_a_secret_is_replaced(text):
    redacted = redact_secrets(text)

    assert REDACTED in redacted
    for secret in ("123456", "correct-horse-battery", "abc123def", "ABC-def_GHI"):
        assert secret not in redacted
    assert "eyJ" not in redacted


def test_an_ordinary_message_is_not_changed():
    text = "Receipt 12 could not be recognized."

    assert redact_secrets(text) == text


def build_record(message, args=None):
    return logging.LogRecord("test", logging.INFO, __file__, 1, message, args, None)


def test_the_filter_rewrites_the_message_and_keeps_the_record():
    record = build_record("Login with code=%s failed", ("654321",))

    assert SecretRedactingFilter().filter(record) is True

    assert record.getMessage() == f"Login with code={REDACTED} failed"


def test_the_filter_survives_a_broken_format_string():
    record = build_record("Value %d", ("not a number",))

    assert SecretRedactingFilter().filter(record) is True

    assert "not a number" not in record.getMessage()


def test_a_handler_with_the_filter_writes_no_secret():
    logger = logging.getLogger("redaction-test")
    logger.propagate = False
    handler = logging.Handler()
    written = []
    handler.emit = lambda record: written.append(record.getMessage())
    handler.addFilter(SecretRedactingFilter())
    logger.addHandler(handler)
    try:
        logger.error("The code=%s was refused", "111222")
    finally:
        logger.removeHandler(handler)

    assert written == [f"The code={REDACTED} was refused"]
