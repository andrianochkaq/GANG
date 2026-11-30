"""Error reporting to Sentry. Nothing is sent while the DSN is empty."""

import sentry_sdk

ENVIRONMENT_NAME = "production"
FILTERED_TEXT = "[Filtered]"


def init_sentry(dsn, release, environment=ENVIRONMENT_NAME):
    """Start Sentry; return whether it was started.

    The Django and Celery integrations switch on by themselves because both
    packages are installed. Personal data is off, and the body of a request
    is dropped in ``remove_request_body``.
    """
    if not dsn:
        return False
    sentry_sdk.init(
        dsn=dsn,
        release=release or None,
        environment=environment,
        send_default_pii=False,
        traces_sample_rate=0.0,
        before_send=remove_request_body,
    )
    return True


def remove_request_body(event, hint):
    """Keep codes, passwords and tokens in request bodies out of Sentry."""
    request = event.get("request")
    if isinstance(request, dict) and "data" in request:
        request["data"] = FILTERED_TEXT
    return event
