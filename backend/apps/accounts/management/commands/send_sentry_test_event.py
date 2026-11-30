import sentry_sdk
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

FLUSH_TIMEOUT_SECONDS = 10


class SentryTestError(Exception):
    """A deliberate error that proves Sentry receives events."""


class Command(BaseCommand):
    help = "Send one test error to Sentry (run on the server after a deploy)."

    def handle(self, *args, **options):
        if not getattr(settings, "SENTRY_DSN_BACKEND", ""):
            raise CommandError("SENTRY_DSN_BACKEND is empty: Sentry is off.")
        event_id = sentry_sdk.capture_exception(
            SentryTestError("FreeCook test error: Sentry is connected.")
        )
        sentry_sdk.flush(timeout=FLUSH_TIMEOUT_SECONDS)
        self.stdout.write(f"A test error was sent to Sentry (event {event_id}).")
