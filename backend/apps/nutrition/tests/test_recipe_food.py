from datetime import date
from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from apps.nutrition.food import (
    RecipeEntryAmountError,
    RecipeNutritionUnknownError,
    add_recipe_food_entry,
    summarize_food_day,
    update_food_entry,
)
from apps.nutrition.models import FoodLog
from apps.products.tests.factories import make_catalog_product, make_category, make_user
from apps.recipes.services import create_recipe

pytestmark = pytest.mark.django_db

FOOD_URL = "/api/food-logs/"
SUMMARY_URL = "/api/food-logs/summary/"
DAY = "2026-06-15"


def client_for(user):
    api_client = APIClient()
    api_client.force_authenticate(user=user)
    return api_client


@pytest.fixture
def user():
    return make_user("anna")


@pytest.fixture
def flour():
    return make_catalog_product(
        make_category("grain", "Крупи"), name="Борошно", unit="g"
    )


def make_recipe(user, flour, *, has_unknown=False, servings=2):
    ingredients = [
        {
            "name": "Борошно",
            "catalog_product": flour,
            "quantity": Decimal("200"),
            "unit": "g",
        }
    ]
    if has_unknown:
        ingredients.append({"name": "Секретний соус", "quantity": Decimal("10")})
    return create_recipe(
        user, title="Млинці", servings=servings, ingredients=ingredients
    )


def log_recipe(api_client, recipe, servings="1", day=DAY):
    body = {
        "day": day,
        "meal": "lunch",
        "recipe": str(recipe.pk),
        "servings": servings,
    }
    return api_client.post(FOOD_URL, body, format="json")


def test_logging_one_serving_adds_its_kcal_to_the_day(user, flour):
    recipe = make_recipe(user, flour)
    api_client = client_for(user)

    response = log_recipe(api_client, recipe)
    summary = api_client.get(SUMMARY_URL, {"date": DAY})

    assert response.status_code == 201
    assert response.data["recipe"] == recipe.pk
    assert response.data["servings"] == "1.0"
    assert response.data["kcal"] == "52.0"
    assert response.data["amount_g"] == "100.0"
    assert response.data["is_approximate"] is False
    assert summary.data["totals"]["kcal"] == "52.0"


def test_two_servings_double_the_entry(user, flour):
    recipe = make_recipe(user, flour)

    response = log_recipe(client_for(user), recipe, servings="2")

    assert response.status_code == 201
    assert response.data["kcal"] == "104.0"
    assert response.data["protein_g"] == "5.8"


def test_a_recipe_with_an_unknown_ingredient_is_marked_approximate(user, flour):
    recipe = make_recipe(user, flour, has_unknown=True)

    response = log_recipe(client_for(user), recipe)

    assert response.status_code == 201
    assert response.data["is_approximate"] is True
    assert response.data["kcal"] == "52.0"


def test_a_recipe_without_catalog_ingredients_cannot_be_logged(user):
    recipe = create_recipe(
        user, title="Сюрприз", ingredients=[{"name": "Щось", "quantity": Decimal("5")}]
    )

    response = log_recipe(client_for(user), recipe)

    assert response.status_code == 400
    assert FoodLog.objects.count() == 0


def test_the_service_refuses_a_recipe_without_catalog_ingredients(user):
    recipe = create_recipe(user, title="Порожній")

    with pytest.raises(RecipeNutritionUnknownError):
        add_recipe_food_entry(user, recipe=recipe, servings=1, meal="lunch")


def test_somebody_elses_recipe_is_400(user, flour):
    recipe = make_recipe(make_user("olena"), flour)

    response = log_recipe(client_for(user), recipe)

    assert response.status_code == 400
    assert FoodLog.objects.count() == 0


@pytest.mark.parametrize(
    "extra",
    [
        {},
        {"servings": "0"},
        {"servings": "1", "amount_g": "100"},
        {"servings": "1", "name": "Борщ", "kcal_per_100g": "50"},
        {"servings": "1", "kcal_per_100g": "50"},
    ],
)
def test_a_wrong_recipe_entry_is_400(user, flour, extra):
    recipe = make_recipe(user, flour)
    body = {"day": DAY, "meal": "lunch", "recipe": str(recipe.pk), **extra}

    response = client_for(user).post(FOOD_URL, body, format="json")

    assert response.status_code == 400


def test_servings_without_a_recipe_are_400(user):
    body = {"day": DAY, "meal": "lunch", "name": "Борщ", "amount_g": "100"}
    body.update(servings="1", kcal_per_100g="50")

    response = client_for(user).post(FOOD_URL, body, format="json")

    assert response.status_code == 400


def test_the_weight_of_a_recipe_entry_cannot_change(user, flour):
    recipe = make_recipe(user, flour)
    api_client = client_for(user)
    entry_id = log_recipe(api_client, recipe).data["id"]

    response = api_client.patch(f"{FOOD_URL}{entry_id}/", {"amount_g": "50"})

    assert response.status_code == 400


def test_the_meal_of_a_recipe_entry_can_change(user, flour):
    recipe = make_recipe(user, flour)
    entry = add_recipe_food_entry(
        user, recipe=recipe, servings=Decimal(1), meal="lunch", day=date(2026, 6, 15)
    )

    updated = update_food_entry(entry, meal="dinner")

    assert updated.meal == "dinner"
    assert updated.kcal == Decimal("52.0")


def test_the_service_refuses_a_new_weight_for_a_recipe_entry(user, flour):
    recipe = make_recipe(user, flour)
    entry = add_recipe_food_entry(user, recipe=recipe, servings=1, meal="lunch")

    with pytest.raises(RecipeEntryAmountError):
        update_food_entry(entry, amount_g=Decimal("50"))


def test_the_entry_keeps_its_values_when_the_recipe_is_deleted(user, flour):
    recipe = make_recipe(user, flour)
    entry = add_recipe_food_entry(
        user, recipe=recipe, servings=1, meal="lunch", day=date(2026, 6, 15)
    )

    recipe.delete()
    entry.refresh_from_db()

    assert entry.recipe is None
    assert summarize_food_day(user, date(2026, 6, 15)).totals.kcal == Decimal("52.0")
