from datetime import date, datetime, time
from zoneinfo import ZoneInfo

import pytest
from django.db import IntegrityError

from apps.accounts.models import UserProfile
from apps.nutrition.models import WaterLog
from apps.nutrition.water import (
    WaterEntryNotFoundError,
    add_water,
    build_water_status,
    calculate_expected_ml,
    delete_water,
    get_day_bounds,
    get_water_profile,
    get_water_status,
    is_in_active_hours,
    list_water_entries,
)
from apps.products.tests.factories import make_user

pytestmark = pytest.mark.django_db

KYIV = ZoneInfo("Europe/Kyiv")


def at(hour, minute=0, day=15):
    return datetime(2026, 6, day, hour, minute, tzinfo=KYIV)


@pytest.fixture
def user():
    return make_user("anna")


@pytest.fixture
def profile(user):
    return UserProfile.objects.create(
        user=user,
        is_water_enabled=True,
        water_goal_ml=2000,
        water_active_from=time(8, 0),
        water_active_until=time(22, 0),
    )


def drink(user, amount_ml, moment):
    return add_water(user, amount_ml, now=moment)


def test_the_profile_is_made_when_it_is_needed(user):
    profile = get_water_profile(user)

    assert profile.user == user
    assert UserProfile.objects.count() == 1
    assert get_water_profile(user) == profile


def test_a_drink_must_be_more_than_zero(user):
    with pytest.raises(IntegrityError):
        WaterLog.objects.create(user=user, amount_ml=0)


@pytest.mark.parametrize(
    ("clock", "expected_ml"),
    [
        (time(6, 0), 0),
        (time(8, 0), 0),
        (time(15, 0), 1000),
        (time(21, 59, 59), 1999),
        (time(22, 0), 2000),
        (time(23, 30), 2000),
    ],
)
def test_the_expected_amount_grows_in_a_line_over_the_active_hours(
    profile, clock, expected_ml
):
    assert calculate_expected_ml(profile, clock) == expected_ml


def test_active_hours_that_do_not_start_before_they_end_have_no_pace(profile):
    profile.water_active_from = time(22, 0)
    profile.water_active_until = time(8, 0)

    assert calculate_expected_ml(profile, time(23, 0)) == 0
    assert is_in_active_hours(profile, time(23, 0)) is False
    assert build_water_status(profile, 0, at(23)).is_behind is False


@pytest.mark.parametrize(
    ("clock", "is_inside"),
    [
        (time(7, 59), False),
        (time(8, 0), True),
        (time(21, 59), True),
        (time(22, 0), False),
    ],
)
def test_active_hours_start_included_and_end_excluded(profile, clock, is_inside):
    assert is_in_active_hours(profile, clock) is is_inside


@pytest.mark.parametrize(
    ("total_ml", "is_behind"),
    [
        (0, True),
        (749, True),
        (750, False),
        (1000, False),
    ],
)
def test_a_user_is_behind_when_more_than_a_glass_under_the_pace(
    profile, total_ml, is_behind
):
    status = build_water_status(profile, total_ml, at(15))

    assert status.expected_ml == 1000
    assert status.is_behind is is_behind


def test_a_user_who_reached_the_goal_is_never_behind(profile):
    status = build_water_status(profile, 2000, at(23))

    assert status.is_goal_reached is True
    assert status.is_behind is False


def test_nobody_is_behind_at_the_start_of_the_active_hours(profile):
    assert build_water_status(profile, 0, at(8)).is_behind is False


def test_the_status_adds_up_only_today_s_drinks(user, profile):
    drink(user, 300, at(9, day=14))
    drink(user, 500, at(9))
    drink(user, 250, at(13))
    drink(user, 400, at(0, 0, day=16))

    status = get_water_status(user, now=at(15))

    assert status.day == date(2026, 6, 15)
    assert status.total_ml == 750
    assert status.goal_ml == 2000
    assert status.is_behind is False


def test_the_status_of_a_past_day_is_never_behind(user, profile):
    drink(user, 100, at(9, day=14))

    status = get_water_status(user, day=date(2026, 6, 14), now=at(15))

    assert status.total_ml == 100
    assert status.is_behind is False


def test_the_day_is_a_calendar_day_in_the_app_time_zone(user, profile):
    drink(user, 200, at(0, 0))
    drink(user, 300, at(23, 59))

    assert get_water_status(user, now=at(23, 59)).total_ml == 500
    start, end = get_day_bounds(date(2026, 6, 15))
    assert start == at(0, 0)
    assert end == at(0, 0, day=16)


def test_list_water_entries_gives_one_day_earliest_first(user, profile):
    late = drink(user, 250, at(18))
    early = drink(user, 500, at(9))
    drink(user, 100, at(9, day=16))

    assert list(list_water_entries(user, date(2026, 6, 15))) == [early, late]


def test_only_the_users_own_drinks_count(user, profile):
    drink(make_user("petro"), 900, at(10))

    assert get_water_status(user, now=at(12)).total_ml == 0


def test_delete_water_removes_the_drink(user, profile):
    entry = drink(user, 250, at(10))

    delete_water(user, entry.pk)

    assert WaterLog.objects.count() == 0


def test_delete_water_cannot_remove_somebody_elses_drink(user, profile):
    entry = drink(make_user("petro"), 250, at(10))

    with pytest.raises(WaterEntryNotFoundError):
        delete_water(user, entry.pk)

    assert WaterLog.objects.count() == 1
