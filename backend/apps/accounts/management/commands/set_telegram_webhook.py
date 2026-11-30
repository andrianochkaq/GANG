from urllib.parse import urlsplit

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.urls import reverse

from apps.accounts.telegram_bot import TelegramError, call_telegram_api

ALLOWED_UPDATES = ["message", "callback_query"]


class Command(BaseCommand):
    help = "Point the Telegram bot webhook at the production site (run on deploy)."

    def handle(self, *args, **options):
        if not settings.TELEGRAM_BOT_TOKEN:
            self.stdout.write("TELEGRAM_BOT_TOKEN is empty: the webhook was not set.")
            return
        if not settings.TELEGRAM_WEBHOOK_SECRET:
            raise CommandError(
                "TELEGRAM_WEBHOOK_SECRET is empty: the webhook would refuse "
                "every call from Telegram."
            )
        webhook_url = build_webhook_url()
        try:
            call_telegram_api(
                "setWebhook",
                {
                    "url": webhook_url,
                    "secret_token": settings.TELEGRAM_WEBHOOK_SECRET,
                    "allowed_updates": ALLOWED_UPDATES,
                },
            )
            info = call_telegram_api("getWebhookInfo")
        except TelegramError as error:
            raise CommandError(str(error)) from None
        if not isinstance(info, dict) or info.get("url") != webhook_url:
            raise CommandError("Telegram did not keep the webhook address.")
        self.stdout.write(f"The Telegram webhook is set to {webhook_url}")


def build_webhook_url():
    frontend = urlsplit(settings.FRONTEND_URL)
    return f"{frontend.scheme}://{frontend.netloc}{reverse('telegram-webhook')}"
