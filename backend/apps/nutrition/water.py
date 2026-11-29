"""Water log: add and remove drinks, today's total against the goal.

A day is a calendar day in ``settings.TIME_ZONE`` (the app has one time
zone). The goal and the active hours come from the user's ``UserProfile``.

``is_behind`` tells whether the user drinks slower than the pace that
reaches the goal by the end of the active hours. The expected amount grows
in a straight line from 0 at ``water_active_from`` to the goal at
``water_active_until``, and the user is behind when the total is more than
``WATER_PACE_TOLERANCE_ML`` (one glass) under it. Once the goal is
reached the user is never behind. A profile whose active hours do not
start before they end has no pace: nobody is behind.
"""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

from django.db.models import Sum
from django.utils import timezone

from apps.accounts.models import UserProfile

from .models import WaterLog

WATER_PACE_TOLERANCE_ML = 250
SECONDS_PER_MINUTE = 60
SECONDS_PER_HOUR = 60 * SECONDS_PER_MINUTE


class WaterEntryNotFoundError(Exception):
    """The drink does not exist or belongs to somebody else."""


@dataclass(frozen=True)
class WaterStatus:
    """A day's water: what was drunk, the goal and whether the user is behind."""

    day: date
    goal_ml: int
    total_ml: int
    expected_ml: int
    is_goal_reached: bool
    is_behind: bool


def get_water_profile(user):
    """Return the user's profile; it is made the first time it is needed."""
    profile, _is_created = UserProfile.objects.get_or_create(user=user)
    return profile


def add_water(user, amount_ml, now=None):
    """Record a drink of ``amount_ml`` millilitres taken at ``now``."""
    return WaterLog.objects.create(
        user=user,
        amount_ml=amount_ml,
        logged_at=now or timezone.now(),
    )


def delete_water(user, entry_id):
    """Remove one of the user's drinks (an undo)."""
    deleted_count, _details = WaterLog.objects.filter(user=user, pk=entry_id).delete()
    if deleted_count == 0:
        raise WaterEntryNotFoundError(str(entry_id))


def list_water_entries(user, day):
    """The drinks of ``day``, the earliest first."""
    start, end = get_day_bounds(day)
    return WaterLog.objects.filter(user=user, logged_at__gte=start, logged_at__lt=end)


def get_water_status(user, day=None, now=None):
    """The water status of ``user`` for ``day`` (today by default).

    Only today can be behind: the pace of a day that is over is not asked.
    """
    now = now or timezone.now()
    today = get_local_date(now)
    day = day or today
    profile = get_water_profile(user)
    start, end = get_day_bounds(day)
    total = WaterLog.objects.filter(
        user=user, logged_at__gte=start, logged_at__lt=end
    ).aggregate(total=Sum("amount_ml"))["total"]
    status = build_water_status(profile, total or 0, now)
    if day == today:
        return status
    return WaterStatus(
        day=day,
        goal_ml=status.goal_ml,
        total_ml=status.total_ml,
        expected_ml=status.goal_ml,
        is_goal_reached=status.is_goal_reached,
        is_behind=False,
    )


def build_water_status(profile, total_ml, now):
    """The status of today at ``now`` for a total already worked out."""
    goal_ml = profile.water_goal_ml
    is_goal_reached = total_ml >= goal_ml
    expected_ml = calculate_expected_ml(profile, get_local_time(now))
    is_behind = (
        not is_goal_reached
        and has_active_hours(profile)
        and total_ml + WATER_PACE_TOLERANCE_ML < expected_ml
    )
    return WaterStatus(
        day=get_local_date(now),
        goal_ml=goal_ml,
        total_ml=total_ml,
        expected_ml=expected_ml,
        is_goal_reached=is_goal_reached,
        is_behind=is_behind,
    )


def has_active_hours(profile):
    """Active hours need to start before they end (no overnight window)."""
    return profile.water_active_from < profile.water_active_until


def is_in_active_hours(profile, local_time):
    """Tell whether ``local_time`` is from the start of the hours, before the end."""
    return (
        has_active_hours(profile)
        and profile.water_active_from <= local_time < profile.water_active_until
    )


def calculate_expected_ml(profile, local_time):
    """How much the user should have drunk by ``local_time``, in whole ml."""
    if not has_active_hours(profile):
        return 0
    start = _count_seconds(profile.water_active_from)
    span = _count_seconds(profile.water_active_until) - start
    elapsed = min(max(_count_seconds(local_time) - start, 0), span)
    return profile.water_goal_ml * elapsed // span


def get_local_date(moment):
    return get_local_time_and_date(moment).date()


def get_local_time(moment):
    return get_local_time_and_date(moment).time()


def get_local_time_and_date(moment):
    return timezone.localtime(moment, timezone.get_default_timezone())


def get_day_bounds(day):
    """The first moment of ``day`` and of the day after it, as aware datetimes."""
    zone = timezone.get_default_timezone()
    start = datetime.combine(day, time.min, tzinfo=zone)
    end = datetime.combine(day + timedelta(days=1), time.min, tzinfo=zone)
    return start, end


def _count_seconds(clock_time):
    return (
        clock_time.hour * SECONDS_PER_HOUR
        + clock_time.minute * SECONDS_PER_MINUTE
        + clock_time.second
    )
