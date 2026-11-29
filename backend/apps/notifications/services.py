"""Notifications: one service, two channels, each optional.

``notify_user`` sends a reminder to every channel the user has turned on:
web push to their browsers and a Telegram message from the FreeCook bot.
Both, one or none can be on. A channel that fails never stops the other,
and a failure is logged without addresses, keys or tokens.

Telegram works only for an account linked to Telegram: the link is made
by the bot, in a private chat the user started, which is the only chat
the bot can write to.
"""

import json
import logging
from dataclasses import dataclass

from django.conf import settings
from pywebpush import WebPushException, webpush

from apps.accounts.telegram_bot import send_telegram_message
from apps.notifications.models import NotificationPreference

logger = logging.getLogger(__name__)

CHANNEL_WEB_PUSH = "web_push"
CHANNEL_TELEGRAM = "telegram"
# A push service answers 404 or 410 for a subscription that is gone for good.
EXPIRED_PUSH_STATUS_CODES = (404, 410)
PUSH_TTL_SECONDS = 24 * 60 * 60
PUSH_TIMEOUT_SECONDS = 10


class ChannelUnavailableError(Exception):
    """A channel the user turned on cannot send right now."""


@dataclass(frozen=True)
class NotificationResult:
    """Channels that delivered and channels that failed.

    A channel that is on but has nobody to send to (no browser subscribed,
    no Telegram link) is in neither list.
    """

    sent: tuple
    failed: tuple


def is_telegram_available(user):
    """Telegram can be turned on only for an account linked to Telegram."""
    return user.telegram_id is not None


def is_web_push_configured():
    """Web push needs the whole VAPID setup."""
    return bool(
        settings.VAPID_PUBLIC_KEY
        and settings.VAPID_PRIVATE_KEY
        and settings.VAPID_SUBJECT
    )


def notify_user(user, title, body, url=""):
    """Send a reminder to every channel the user has on.

    Returns which channels delivered and which failed. With both channels
    off, or no preference saved yet, nothing is sent.
    """
    preference = NotificationPreference.objects.filter(user=user).first()
    if preference is None:
        return NotificationResult(sent=(), failed=())
    channels = []
    if preference.is_web_push_enabled:
        channels.append(
            (CHANNEL_WEB_PUSH, lambda: _send_web_push(user, title, body, url))
        )
    if preference.is_telegram_enabled:
        channels.append(
            (CHANNEL_TELEGRAM, lambda: _send_telegram(user, title, body, url))
        )
    sent = []
    failed = []
    for channel, send in channels:
        try:
            is_delivered = send()
        except Exception as error:
            # One broken channel must not stop the other one.
            logger.warning("The %s channel failed: %s", channel, type(error).__name__)
            failed.append(channel)
        else:
            if is_delivered:
                sent.append(channel)
    return NotificationResult(sent=tuple(sent), failed=tuple(failed))


def _send_telegram(user, title, body, url):
    if not is_telegram_available(user):
        return False
    lines = [title, body, url]
    send_telegram_message(user.telegram_id, "\n".join(line for line in lines if line))
    return True


def _send_web_push(user, title, body, url):
    subscriptions = list(user.push_subscriptions.order_by("created_at", "id"))
    if not subscriptions:
        return False
    if not is_web_push_configured():
        raise ChannelUnavailableError("Web push is not configured.")
    payload = json.dumps({"title": title, "body": body, "url": url})
    delivered_count = 0
    failed_count = 0
    for subscription in subscriptions:
        try:
            _push_to_subscription(subscription, payload)
        except WebPushException as error:
            status_code = getattr(error.response, "status_code", None)
            if status_code in EXPIRED_PUSH_STATUS_CODES:
                subscription.delete()
                continue
            failed_count += 1
            logger.warning("A web push was refused with status %s.", status_code)
        except Exception as error:
            failed_count += 1
            logger.warning("A web push failed: %s", type(error).__name__)
        else:
            delivered_count += 1
    if delivered_count == 0 and failed_count > 0:
        raise ChannelUnavailableError("No browser got the web push.")
    return delivered_count > 0


def _push_to_subscription(subscription, payload):
    webpush(
        subscription_info={
            "endpoint": subscription.endpoint,
            "keys": {
                "p256dh": subscription.p256dh_key,
                "auth": subscription.auth_key,
            },
        },
        data=payload,
        vapid_private_key=settings.VAPID_PRIVATE_KEY,
        # The library adds to this dict, so every call gets its own.
        vapid_claims={"sub": settings.VAPID_SUBJECT},
        ttl=PUSH_TTL_SECONDS,
        timeout=PUSH_TIMEOUT_SECONDS,
    )
