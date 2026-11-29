import uuid
from datetime import date

import pytest
from rest_framework.test import APIClient

from apps.nutrition.models import WaterLog
from apps.products.tests.factories import make_user

pytestmark = pytest.mark.django_db

WATER_URL = "/api/water/"
ENTRIES_URL = "/api/water/entries/"


def client_for(user):
    api_client = APIClient()
    api_client.force_authenticate(user=user)
    return api_client


@pytest.fixture
def user():
    return make_user("anna")


def test_the_water_api_needs_a_signed_in_user():
    api_client = APIClient()

    assert api_client.get(WATER_URL).status_code == 401
    assert api_client.post(ENTRIES_URL, {"amount_ml": 250}).status_code == 401
    assert api_client.delete(f"{ENTRIES_URL}{uuid.uuid4()}/").status_code == 401


def test_the_status_of_a_new_user_is_empty_with_the_default_goal(user):
    response = client_for(user).get(WATER_URL)

    assert response.status_code == 200
    assert response.data["goal_ml"] == 2000
    assert response.data["total_ml"] == 0
    assert response.data["is_goal_reached"] is False
    assert isinstance(response.data["is_behind"], bool)
    assert response.data["entries"] == []


def test_adding_a_drink_returns_it_with_the_status(user):
    api_client = client_for(user)

    response = api_client.post(ENTRIES_URL, {"amount_ml": 250})

    assert response.status_code == 201
    assert response.data["entry"]["amount_ml"] == 250
    assert response.data["status"]["total_ml"] == 250
    assert len(response.data["status"]["entries"]) == 1


def test_the_drinks_are_still_there_after_a_reload(user):
    api_client = client_for(user)
    api_client.post(ENTRIES_URL, {"amount_ml": 250})
    api_client.post(ENTRIES_URL, {"amount_ml": 500})

    response = api_client.get(WATER_URL)

    assert response.data["total_ml"] == 750
    assert [entry["amount_ml"] for entry in response.data["entries"]] == [250, 500]


def test_reaching_the_goal_is_reported(user):
    api_client = client_for(user)
    api_client.post(ENTRIES_URL, {"amount_ml": 2000})

    response = api_client.get(WATER_URL)

    assert response.data["total_ml"] == 2000
    assert response.data["is_goal_reached"] is True
    assert response.data["is_behind"] is False


@pytest.mark.parametrize("amount_ml", [0, -5, 2001, "много", None])
def test_a_wrong_amount_is_400(user, amount_ml):
    response = client_for(user).post(
        ENTRIES_URL, {"amount_ml": amount_ml}, format="json"
    )

    assert response.status_code == 400
    assert "amount_ml" in response.data["fields"]
    assert WaterLog.objects.count() == 0


def test_the_status_of_another_day_has_no_drinks_of_today(user):
    api_client = client_for(user)
    api_client.post(ENTRIES_URL, {"amount_ml": 250})

    response = api_client.get(WATER_URL, {"date": "2020-01-01"})

    assert response.status_code == 200
    assert response.data["date"] == date(2020, 1, 1)
    assert response.data["total_ml"] == 0
    assert response.data["is_behind"] is False


def test_a_wrong_date_is_400(user):
    response = client_for(user).get(WATER_URL, {"date": "yesterday"})

    assert response.status_code == 400
    assert "date" in response.data["fields"]


def test_a_drink_can_be_taken_back(user):
    api_client = client_for(user)
    entry_id = api_client.post(ENTRIES_URL, {"amount_ml": 250}).data["entry"]["id"]

    response = api_client.delete(f"{ENTRIES_URL}{entry_id}/")

    assert response.status_code == 204
    assert WaterLog.objects.count() == 0


def test_somebody_else_s_drink_cannot_be_taken_back(user):
    other = make_user("petro")
    entry_id = (
        client_for(other).post(ENTRIES_URL, {"amount_ml": 250}).data["entry"]["id"]
    )

    response = client_for(user).delete(f"{ENTRIES_URL}{entry_id}/")

    assert response.status_code == 404
    assert WaterLog.objects.count() == 1


def test_my_status_does_not_include_other_users_drinks(user):
    client_for(make_user("petro")).post(ENTRIES_URL, {"amount_ml": 900})

    response = client_for(user).get(WATER_URL)

    assert response.data["total_ml"] == 0
