"""Celery entry points of the nutrition app."""

from celery import shared_task

from .reminders import remind_users_behind_on_water


@shared_task
def send_water_reminders():
    """The hourly water check (see ``CELERY_BEAT_SCHEDULE``)."""
    return remind_users_behind_on_water()
