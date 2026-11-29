"""Water reminders: who is behind, and telling them.

``remind_users_behind_on_water`` runs every hour (``tasks.py``). It looks
at the users who turned water on and, for each one who is inside their
active hours and behind the pace (see ``water.py``), sends one reminder
through the notification service. Nobody is reminded outside their active
hours, and nobody who has reached the goal that day.
"""

import logging

from django.db.models import Q, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone

from apps.accounts.models import UserProfile
from apps.notifications.services import notify_user

from .water import (
    build_water_status,
    get_day_bounds,
    get_local_date,
    get_local_time,
    is_in_active_hours,
)

logger = logging.getLogger(__name__)

REMINDER_TITLE = "Час випити води"


def remind_users_behind_on_water(now=None):
    """Remind every user who is behind on water; return how many were asked.

    A user whose channels all fail or are off still counts as asked: the
    notification service decides what is delivered.
    """
    now = now or timezone.now()
    local_time = get_local_time(now)
    start, end = get_day_bounds(get_local_date(now))
    today_logs = Q(user__water_logs__logged_at__gte=start) & Q(
        user__water_logs__logged_at__lt=end
    )
    profiles = (
        UserProfile.objects.filter(is_water_enabled=True)
        .select_related("user")
        .annotate(
            today_ml=Coalesce(
                Sum("user__water_logs__amount_ml", filter=today_logs),
                0,
            )
        )
    )
    reminded_count = 0
    for profile in profiles.iterator():
        if not is_in_active_hours(profile, local_time):
            continue
        status = build_water_status(profile, profile.today_ml, now)
        if not status.is_behind:
            continue
        try:
            notify_user(profile.user, REMINDER_TITLE, _build_reminder_body(status))
        except Exception as error:
            # One user's failure must not stop the reminders of the others.
            logger.warning("A water reminder failed: %s", type(error).__name__)
            continue
        reminded_count += 1
    return reminded_count


def _build_reminder_body(status):
    return (
        f"Сьогодні випито {status.total_ml} із {status.goal_ml} мл. "
        "Час додати склянку води."
    )
