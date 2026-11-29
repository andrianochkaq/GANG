import pytest
from celery.schedules import crontab
from django.conf import settings

from apps.nutrition import tasks
from apps.nutrition.tasks import send_water_reminders


def test_the_task_runs_the_reminders_and_returns_the_count(monkeypatch):
    monkeypatch.setattr(tasks, "remind_users_behind_on_water", lambda: 3)

    assert send_water_reminders() == 3


def test_beat_runs_the_task_every_hour_on_the_hour():
    entry = settings.CELERY_BEAT_SCHEDULE["send-water-reminders"]

    assert entry["task"] == send_water_reminders.name
    assert entry["schedule"] == crontab(minute=0)


@pytest.mark.django_db
def test_the_task_runs_without_users():
    assert send_water_reminders() == 0
