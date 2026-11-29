from datetime import datetime, time
from zoneinfo import ZoneInfo

import pytest

from apps.accounts.models import UserProfile
from apps.nutrition import reminders
from apps.nutrition.reminders import REMINDER_TITLE, remind_users_behind_on_water
from apps.nutrition.water import add_water
from apps.products.tests.factories import make_user

pytestmark = pytest.mark.django_db

KYIV = ZoneInfo("Europe/Kyiv")


def at(hour, minute=0, day=15):
    return datetime(2026, 6, day, hour, minute, tzinfo=KYIV)


@pytest.fixture
def sent(monkeypatch):
    """Replace the notification service; ``calls`` is who was reminded."""
    state = {"calls": [], "fail_for": set()}

    def fake_notify(user, title, body, url=""):
        if user.pk in state["fail_for"]:
            raise RuntimeError("channel down")
        state["calls"].append((user, title, body))

    monkeypatch.setattr(reminders, "notify_user", fake_notify)
    return state


def make_water_user(nickname, **profile_fields):
    user = make_user(nickname)
    fields = {"is_water_enabled": True, "water_goal_ml": 2000}
    fields.update(profile_fields)
    UserProfile.objects.create(user=user, **fields)
    return user


def test_a_user_who_is_behind_gets_a_reminder(sent):
    user = make_water_user("anna")
    add_water(user, 300, now=at(9))

    count = remind_users_behind_on_water(now=at(15))

    assert count == 1
    [(reminded, title, body)] = sent["calls"]
    assert reminded == user
    assert title == REMINDER_TITLE
    assert body == "Сьогодні випито 300 із 2000 мл. Час додати склянку води."


def test_a_user_with_no_drinks_today_is_reminded(sent):
    make_water_user("anna")

    assert remind_users_behind_on_water(now=at(15)) == 1


def test_a_user_at_the_goal_gets_no_more_reminders_that_day(sent):
    user = make_water_user("anna")
    add_water(user, 1000, now=at(9))
    add_water(user, 1000, now=at(12))

    for hour in range(8, 22):
        assert remind_users_behind_on_water(now=at(hour)) == 0

    assert sent["calls"] == []


@pytest.mark.parametrize("hour", [0, 5, 7, 22, 23])
def test_nobody_is_reminded_outside_the_active_hours(sent, hour):
    make_water_user("anna")

    assert remind_users_behind_on_water(now=at(hour, 0)) == 0
    assert sent["calls"] == []


def test_the_active_hours_of_each_user_are_used(sent):
    morning = make_water_user(
        "anna", water_active_from=time(6, 0), water_active_until=time(12, 0)
    )
    evening = make_water_user(
        "olga", water_active_from=time(14, 0), water_active_until=time(23, 0)
    )

    remind_users_behind_on_water(now=at(10))

    assert [call[0] for call in sent["calls"]] == [morning]
    sent["calls"].clear()

    remind_users_behind_on_water(now=at(20))

    assert [call[0] for call in sent["calls"]] == [evening]


def test_a_user_with_water_turned_off_is_not_reminded(sent):
    make_water_user("anna", is_water_enabled=False)

    assert remind_users_behind_on_water(now=at(15)) == 0


def test_yesterday_s_drinks_do_not_count_today(sent):
    user = make_water_user("anna")
    add_water(user, 2000, now=at(20, day=14))

    assert remind_users_behind_on_water(now=at(15)) == 1


def test_one_failing_user_does_not_stop_the_others(sent):
    first = make_water_user("anna")
    make_water_user("olga")
    sent["fail_for"].add(first.pk)

    count = remind_users_behind_on_water(now=at(15))

    assert count == 1
    assert [call[0].nickname for call in sent["calls"]] == ["olga"]
