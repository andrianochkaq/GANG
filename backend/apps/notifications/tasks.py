"""Celery tasks of the notifications app."""

from celery import shared_task
from django.contrib.auth import get_user_model

from apps.notifications.services import notify_user


@shared_task
def send_notification(user_id, title, body, url=""):
    """Send a reminder to the user's channels; return what happened.

    The channels handle their own failures, so the task is not retried: a
    retry would send the reminder again to the channel that worked.
    """
    user = get_user_model().objects.filter(pk=user_id).first()
    if user is None:
        return {"sent": [], "failed": []}
    result = notify_user(user, title, body, url)
    return {"sent": list(result.sent), "failed": list(result.failed)}
