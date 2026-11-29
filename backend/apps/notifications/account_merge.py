"""Moves the notification settings of a merged account to the account that stays."""

from apps.accounts.services.merge import merge_one_to_one_row

from .models import NotificationPreference, PushSubscription


def merge_notification_data(target, source):
    """Give ``target`` the devices and, if it has none of its own, the channels."""
    PushSubscription.objects.filter(user=source).update(user=target)
    merge_one_to_one_row(NotificationPreference, target, source)
