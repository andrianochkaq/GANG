import uuid

import pytest
from rest_framework.test import APIClient

from apps.accounts.models import UserProfile
from apps.nutrition.models import FoodLog
from apps.products.tests.factories import make_catalog_product, make_category, make_user

pytestmark = pytest.mark.django_db

FOOD_URL = "/api/food-logs/"
SUMMARY_URL = "/api/food-logs/summary/"
DAY = "2026-06-15"


def client_for(user):
    api_client = APIClient()
    api_client.force_authenticate(user=user)
    return api_client


def entry_url(entry_id):
    return f"{FOOD_URL}{entry_id}/"


@pytest.fixture
def user():
    return make_user("anna")


@pytest.fixture
def milk():
    return make_catalog_product(make_category("dairy", "Молочне"), name="Молоко")


def add_milk(api_client, milk, amount_g="250", meal="breakfast", day=DAY):
    body = {
        "day": day,
        "meal": meal,
        "amount_g": amount_g,
        "catalog_product": str(milk.pk),
    }
    return api_client.post(FOOD_URL, body, format="json")


def test_the_food_api_needs_a_signed_in_user():
    api_client = APIClient()

    assert api_client.get(FOOD_URL).status_code == 401
    assert api_client.get(SUMMARY_URL).status_code == 401
    assert api_client.post(FOOD_URL, {}).status_code == 401
    assert api_client.delete(entry_url(uuid.uuid4())).status_code == 401


def test_adding_a_catalog_product_works_the_nutrition_out(user, milk):
    response = add_milk(client_for(user), milk)

    assert response.status_code == 201
    assert response.data["name"] == "Молоко"
    assert response.data["meal"] == "breakfast"
    assert response.data["amount_g"] == "250.0"
    assert response.data["kcal"] == "130.0"
    assert response.data["protein_g"] == "7.3"
    assert response.data["fat_g"] == "6.3"
    assert response.data["carbs_g"] == "12.0"


def test_adding_a_custom_food_needs_its_calories(user):
    api_client = client_for(user)

    wrong = api_client.post(
        FOOD_URL, {"meal": "lunch", "amount_g": "300", "name": "Борщ"}, format="json"
    )
    right = api_client.post(
        FOOD_URL,
        {"meal": "lunch", "amount_g": "300", "name": "Борщ", "kcal_per_100g": "45"},
        format="json",
    )

    assert wrong.status_code == 400
    assert "kcal_per_100g" in wrong.data["fields"]
    assert right.status_code == 201
    assert right.data["kcal"] == "135.0"
    assert right.data["catalog_product"] is None


def test_a_food_needs_a_catalog_product_or_a_name(user):
    response = client_for(user).post(
        FOOD_URL, {"meal": "lunch", "amount_g": "100"}, format="json"
    )

    assert response.status_code == 400
    assert "name" in response.data["fields"]
    assert FoodLog.objects.count() == 0


def test_a_food_cannot_be_both_a_catalog_product_and_a_name(user, milk):
    body = {
        "meal": "lunch",
        "amount_g": "100",
        "catalog_product": str(milk.pk),
        "name": "Молоко домашнє",
    }

    response = client_for(user).post(FOOD_URL, body, format="json")

    assert response.status_code == 400
    assert "catalog_product" in response.data["fields"]
    assert FoodLog.objects.count() == 0


def test_a_catalog_product_brings_its_own_values(user, milk):
    body = {
        "meal": "lunch",
        "amount_g": "100",
        "catalog_product": str(milk.pk),
        "kcal_per_100g": "45",
    }

    response = client_for(user).post(FOOD_URL, body, format="json")

    assert response.status_code == 400
    assert "kcal_per_100g" in response.data["fields"]
    assert FoodLog.objects.count() == 0


@pytest.mark.parametrize(
    "body",
    [
        {"meal": "brunch", "amount_g": "100"},
        {"meal": "lunch", "amount_g": "0"},
        {"meal": "lunch", "amount_g": "10001"},
        {"meal": "lunch", "amount_g": "10.25"},
        {"meal": "lunch"},
    ],
)
def test_a_wrong_meal_or_amount_is_400(user, milk, body):
    body = {**body, "catalog_product": str(milk.pk)}

    response = client_for(user).post(FOOD_URL, body, format="json")

    assert response.status_code == 400
    assert FoodLog.objects.count() == 0


def test_an_unknown_catalog_product_is_400(user):
    body = {"meal": "lunch", "amount_g": "100", "catalog_product": str(uuid.uuid4())}

    response = client_for(user).post(FOOD_URL, body, format="json")

    assert response.status_code == 400
    assert "catalog_product" in response.data["fields"]


def test_the_list_shows_one_day_and_can_filter_by_meal(user, milk):
    api_client = client_for(user)
    add_milk(api_client, milk, meal="breakfast")
    add_milk(api_client, milk, meal="lunch")
    add_milk(api_client, milk, day="2026-06-16")

    everything = api_client.get(FOOD_URL, {"date": DAY})
    lunch = api_client.get(FOOD_URL, {"date": DAY, "meal": "lunch"})

    assert everything.status_code == 200
    assert everything.data["date"] == DAY
    assert [entry["meal"] for entry in everything.data["entries"]] == [
        "breakfast",
        "lunch",
    ]
    assert [entry["meal"] for entry in lunch.data["entries"]] == ["lunch"]


@pytest.mark.parametrize("query", [{"date": "yesterday"}, {"meal": "brunch"}])
def test_a_wrong_filter_is_400(user, query):
    assert client_for(user).get(FOOD_URL, query).status_code == 400


def test_only_the_owner_can_read_their_entries(user, milk):
    entry_id = add_milk(client_for(user), milk).data["id"]
    stranger = client_for(make_user("petro"))

    assert stranger.get(FOOD_URL, {"date": DAY}).data["entries"] == []
    assert stranger.get(entry_url(entry_id)).status_code == 404
    assert stranger.patch(entry_url(entry_id), {"amount_g": "1"}).status_code == 404
    assert stranger.delete(entry_url(entry_id)).status_code == 404
    assert client_for(user).get(entry_url(entry_id)).status_code == 200
    assert FoodLog.objects.count() == 1


def test_changing_the_amount_works_the_nutrition_out_again(user, milk):
    api_client = client_for(user)
    entry_id = add_milk(api_client, milk).data["id"]

    response = api_client.patch(
        entry_url(entry_id), {"amount_g": "100", "meal": "snack"}, format="json"
    )

    assert response.status_code == 200
    assert response.data["meal"] == "snack"
    assert response.data["kcal"] == "52.0"


def test_a_wrong_change_is_400(user, milk):
    api_client = client_for(user)
    entry_id = add_milk(api_client, milk).data["id"]

    response = api_client.patch(entry_url(entry_id), {"amount_g": "0"}, format="json")

    assert response.status_code == 400


def test_an_entry_can_be_removed(user, milk):
    api_client = client_for(user)
    entry_id = add_milk(api_client, milk).data["id"]

    response = api_client.delete(entry_url(entry_id))

    assert response.status_code == 204
    assert FoodLog.objects.count() == 0


def test_the_summary_compares_the_totals_with_the_goals(user, milk):
    UserProfile.objects.create(
        user=user, kcal_goal=2000, protein_goal_g=100, fat_goal_g=70, carbs_goal_g=250
    )
    api_client = client_for(user)
    add_milk(api_client, milk, amount_g="250", meal="breakfast")
    add_milk(api_client, milk, amount_g="100", meal="snack")

    response = api_client.get(SUMMARY_URL, {"date": DAY})

    assert response.status_code == 200
    assert response.data["totals"]["kcal"] == "182.0"
    assert response.data["goals"]["kcal"] == 2000
    assert response.data["remaining"]["kcal"] == "1818.0"
    assert [meal["meal"] for meal in response.data["meals"]] == [
        "breakfast",
        "lunch",
        "dinner",
        "snack",
    ]
    assert response.data["meals"][0]["totals"]["kcal"] == "130.0"
    assert response.data["meals"][1]["totals"]["kcal"] == "0.0"


def test_the_summary_without_goals_has_nothing_to_compare(user, milk):
    api_client = client_for(user)
    add_milk(api_client, milk)

    response = api_client.get(SUMMARY_URL, {"date": DAY})

    assert response.data["goals"]["kcal"] is None
    assert response.data["remaining"]["kcal"] is None


def test_the_summary_does_not_include_other_users_food(user, milk):
    add_milk(client_for(make_user("petro")), milk)

    response = client_for(user).get(SUMMARY_URL, {"date": DAY})

    assert response.data["totals"]["kcal"] == "0.0"


def test_a_wrong_summary_date_is_400(user):
    assert client_for(user).get(SUMMARY_URL, {"date": "x"}).status_code == 400
