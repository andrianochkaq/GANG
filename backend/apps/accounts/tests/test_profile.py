import datetime

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User, UserProfile

pytestmark = pytest.mark.django_db

PROFILE_URL = "/api/me/profile/"

EVERY_FIELD = {
    "weight_kg": "72.5",
    "height_cm": 178,
    "birth_year": 1990,
    "activity_level": "active",
    "goal": "lose",
    "is_water_enabled": True,
    "water_goal_ml": 2400,
    "water_mode": "automatic",
    "water_active_from": "07:30",
    "water_active_until": "21:00",
    "has_water_in_header": True,
    "is_calories_enabled": True,
    "calories_mode": "automatic",
    "kcal_goal": 2100,
    "protein_goal_g": 120,
    "fat_goal_g": 70,
    "carbs_goal_g": 250,
}


def make_user(nickname="anna", **extra):
    return User.objects.create_user(nickname, email=f"{nickname}@example.com", **extra)


def client_for(user):
    api_client = APIClient()
    api_client.force_authenticate(user=user)
    return api_client


@pytest.fixture
def user():
    return make_user()


def test_first_read_makes_a_profile_with_every_feature_off(user):
    response = client_for(user).get(PROFILE_URL)

    assert response.status_code == 200
    assert response.data["is_water_enabled"] is False
    assert response.data["is_calories_enabled"] is False
    assert response.data["has_water_in_header"] is False
    assert response.data["goal"] == "maintain"
    assert response.data["water_goal_ml"] == 2000
    assert response.data["water_active_from"] == "08:00"
    assert response.data["water_active_until"] == "22:00"
    assert response.data["weight_kg"] is None
    assert UserProfile.objects.filter(user=user).count() == 1


def test_reading_twice_keeps_one_profile(user):
    client_for(user).get(PROFILE_URL)
    client_for(user).get(PROFILE_URL)

    assert UserProfile.objects.count() == 1


def test_profile_reads_and_updates_every_field(user):
    response = client_for(user).patch(PROFILE_URL, EVERY_FIELD, format="json")
    reread = client_for(user).get(PROFILE_URL)

    assert response.status_code == 200
    for response_data in (response.data, reread.data):
        for field_name, value in EVERY_FIELD.items():
            assert str(response_data[field_name]) == str(value), field_name


def test_profile_gender_comes_from_the_user_and_cannot_be_set_here(user):
    user.gender = "female"
    user.save(update_fields=["gender"])

    response = client_for(user).patch(PROFILE_URL, {"gender": "male"}, format="json")

    assert response.status_code == 200
    assert response.data["gender"] == "female"
    user.refresh_from_db()
    assert user.gender == "female"


def test_turning_water_off_hides_it_but_keeps_the_settings(user):
    client_for(user).patch(PROFILE_URL, EVERY_FIELD, format="json")

    response = client_for(user).patch(
        PROFILE_URL, {"is_water_enabled": False}, format="json"
    )

    assert response.status_code == 200
    assert response.data["is_water_enabled"] is False
    assert response.data["water_goal_ml"] == 2400
    assert response.data["water_mode"] == "automatic"
    assert response.data["water_active_from"] == "07:30"
    assert response.data["has_water_in_header"] is True


def test_turning_calories_off_hides_it_but_keeps_the_goals(user):
    client_for(user).patch(PROFILE_URL, EVERY_FIELD, format="json")

    response = client_for(user).patch(
        PROFILE_URL, {"is_calories_enabled": False}, format="json"
    )

    assert response.status_code == 200
    assert response.data["is_calories_enabled"] is False
    assert response.data["kcal_goal"] == 2100
    assert response.data["protein_goal_g"] == 120
    assert response.data["fat_goal_g"] == 70
    assert response.data["carbs_goal_g"] == 250


def test_turning_a_feature_on_again_restores_its_goals(user):
    client_for(user).patch(PROFILE_URL, EVERY_FIELD, format="json")
    client_for(user).patch(PROFILE_URL, {"is_water_enabled": False}, format="json")

    response = client_for(user).patch(
        PROFILE_URL, {"is_water_enabled": True}, format="json"
    )

    assert response.data["is_water_enabled"] is True
    assert response.data["water_goal_ml"] == 2400


def test_measurements_and_calorie_goals_can_be_cleared(user):
    client_for(user).patch(PROFILE_URL, EVERY_FIELD, format="json")

    response = client_for(user).patch(
        PROFILE_URL,
        {"weight_kg": None, "birth_year": None, "kcal_goal": None},
        format="json",
    )

    assert response.status_code == 200
    assert response.data["weight_kg"] is None
    assert response.data["birth_year"] is None
    assert response.data["kcal_goal"] is None
    assert response.data["height_cm"] == 178


def test_a_change_of_one_field_leaves_the_others(user):
    client_for(user).patch(PROFILE_URL, EVERY_FIELD, format="json")

    response = client_for(user).patch(PROFILE_URL, {"goal": "gain"}, format="json")

    assert response.data["goal"] == "gain"
    assert response.data["weight_kg"] == "72.5"
    assert response.data["activity_level"] == "active"


@pytest.mark.parametrize(
    "field_name, value",
    [
        ("weight_kg", "19.9"),
        ("weight_kg", "500.1"),
        ("height_cm", 49),
        ("height_cm", 261),
        ("birth_year", 1899),
        ("birth_year", timezone.localdate().year + 1),
        ("activity_level", "extreme"),
        ("goal", "bulk"),
        ("water_goal_ml", 499),
        ("water_goal_ml", 10001),
        ("water_mode", "smart"),
        ("calories_mode", "smart"),
        ("kcal_goal", 499),
        ("kcal_goal", 10001),
        ("protein_goal_g", -1),
        ("fat_goal_g", 1001),
        ("water_active_from", "25:00"),
        ("is_water_enabled", "maybe"),
    ],
)
def test_wrong_values_are_refused_and_named(user, field_name, value):
    response = client_for(user).patch(PROFILE_URL, {field_name: value}, format="json")

    assert response.status_code == 400
    assert response.data["code"] == "validation_error"
    assert field_name in response.data["fields"]


def test_water_hours_must_run_forward(user):
    response = client_for(user).patch(
        PROFILE_URL,
        {"water_active_from": "22:00", "water_active_until": "08:00"},
        format="json",
    )

    assert response.status_code == 400
    assert "water_active_until" in response.data["fields"]


def test_one_water_hour_is_checked_against_the_saved_other(user):
    response = client_for(user).patch(
        PROFILE_URL, {"water_active_from": "23:00"}, format="json"
    )

    assert response.status_code == 400
    assert "water_active_until" in response.data["fields"]
    profile = UserProfile.objects.get(user=user)
    assert profile.water_active_from == datetime.time(8, 0)


def test_every_person_has_their_own_profile(user):
    other = make_user("olga")
    client_for(user).patch(PROFILE_URL, {"goal": "lose"}, format="json")

    response = client_for(other).get(PROFILE_URL)

    assert response.data["goal"] == "maintain"
    assert UserProfile.objects.count() == 1


def test_profile_cannot_be_replaced_with_put(user):
    response = client_for(user).put(PROFILE_URL, EVERY_FIELD, format="json")

    assert response.status_code == 405


def test_profile_needs_signing_in():
    response = APIClient().get(PROFILE_URL)

    assert response.status_code in (401, 403)


def test_profile_goes_with_the_user(user):
    client_for(user).get(PROFILE_URL)

    user.delete()

    assert UserProfile.objects.count() == 0
