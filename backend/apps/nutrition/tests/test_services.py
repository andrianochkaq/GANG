from datetime import date
from decimal import Decimal

import pytest

from apps.accounts.models import User, UserProfile
from apps.nutrition.services import apply_automatic_goals

TODAY = date(2026, 11, 29)


def build_profile(gender="male", **fields):
    values = {
        "weight_kg": Decimal("80"),
        "height_cm": 180,
        "birth_year": 1996,
        "activity_level": "moderate",
        "goal": "maintain",
        "water_mode": "automatic",
        "calories_mode": "automatic",
        "water_goal_ml": 1234,
        "kcal_goal": 1111,
        "protein_goal_g": 11,
        "fat_goal_g": 22,
        "carbs_goal_g": 33,
    }
    values.update(fields)
    return UserProfile(user=User(gender=gender), **values)


def test_automatic_mode_works_out_water_and_nutrition():
    profile = build_profile()

    apply_automatic_goals(profile, today=TODAY)

    assert profile.water_goal_ml == 2400
    assert profile.kcal_goal == 2759
    assert profile.protein_goal_g == 128
    assert profile.fat_goal_g == 77
    assert profile.carbs_goal_g == 389


def test_a_new_weight_gives_new_goals_in_automatic_mode():
    profile = build_profile()
    apply_automatic_goals(profile, today=TODAY)

    profile.weight_kg = Decimal("90")
    apply_automatic_goals(profile, today=TODAY)

    assert profile.water_goal_ml == 2700
    assert profile.kcal_goal == 2759 + 155
    assert profile.protein_goal_g == 144


def test_manual_mode_keeps_every_goal_when_the_weight_changes():
    profile = build_profile(water_mode="manual", calories_mode="manual")

    apply_automatic_goals(profile, today=TODAY)

    assert profile.water_goal_ml == 1234
    assert profile.kcal_goal == 1111
    assert profile.protein_goal_g == 11
    assert profile.fat_goal_g == 22
    assert profile.carbs_goal_g == 33


def test_only_the_automatic_part_is_worked_out():
    profile = build_profile(calories_mode="manual")

    apply_automatic_goals(profile, today=TODAY)

    assert profile.water_goal_ml == 2400
    assert profile.kcal_goal == 1111

    other = build_profile(water_mode="manual")

    apply_automatic_goals(other, today=TODAY)

    assert other.water_goal_ml == 1234
    assert other.kcal_goal == 2759


def test_water_needs_only_the_weight():
    profile = build_profile(height_cm=None, birth_year=None, activity_level=None)

    apply_automatic_goals(profile, today=TODAY)

    assert profile.water_goal_ml == 2400
    assert profile.kcal_goal == 1111


@pytest.mark.parametrize(
    "missing_field", ["weight_kg", "height_cm", "birth_year", "activity_level"]
)
def test_a_missing_measurement_leaves_the_calorie_goals(missing_field):
    profile = build_profile(**{missing_field: None})

    apply_automatic_goals(profile, today=TODAY)

    assert profile.kcal_goal == 1111
    assert profile.protein_goal_g == 11
    assert profile.fat_goal_g == 22
    assert profile.carbs_goal_g == 33


def test_a_missing_weight_leaves_the_water_goal():
    profile = build_profile(weight_kg=None)

    apply_automatic_goals(profile, today=TODAY)

    assert profile.water_goal_ml == 1234


@pytest.mark.parametrize("gender", ["unset", "other"])
def test_an_unknown_sex_leaves_the_calorie_goals(gender):
    profile = build_profile(gender=gender)

    apply_automatic_goals(profile, today=TODAY)

    assert profile.water_goal_ml == 2400
    assert profile.kcal_goal == 1111


def test_a_woman_gets_the_womans_formula():
    profile = build_profile(
        gender="female",
        weight_kg=Decimal("60"),
        height_cm=165,
        birth_year=2001,
        activity_level="light",
    )

    apply_automatic_goals(profile, today=TODAY)

    assert profile.kcal_goal == 1850
