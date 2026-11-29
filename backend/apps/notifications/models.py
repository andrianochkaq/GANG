"""Notification models: which channels a user wants and their browsers.

A user turns web push and Telegram on or off on their own, so both, one
or none can be on. Web push also needs a browser subscription, and
Telegram needs the account to be linked to Telegram (``User.telegram_id``).
"""

import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone


class NotificationPreference(models.Model):
    """The channels one user wants reminders on. Both are off at first."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notification_preference",
    )
    is_web_push_enabled = models.BooleanField(default=False)
    is_telegram_enabled = models.BooleanField(default=False)

    def __str__(self):
        return f"Notification preference of {self.user}"


class PushSubscription(models.Model):
    """One browser that agreed to get web push for a user.

    ``endpoint``, ``p256dh_key`` and ``auth_key`` come from the browser's
    ``PushSubscription``. They are secrets of the subscription, so they
    are never written to logs. A browser that is gone for good answers
    404 or 410 and its subscription is deleted.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="push_subscriptions",
    )
    endpoint = models.TextField(unique=True)
    p256dh_key = models.CharField(max_length=255)
    auth_key = models.CharField(max_length=255)
    created_at = models.DateTimeField(default=timezone.now)

    def __str__(self):
        return f"Push subscription of {self.user}"
