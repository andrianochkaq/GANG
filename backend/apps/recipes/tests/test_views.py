import uuid
from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from apps.fridges.models import FridgeMembership
from apps.fridges.services import create_fridge
from apps.products.tests.factories import (
    make_catalog_product,
    make_category,
    make_user,
)
from apps.recipes.models import Recipe, RecipeIngredient, RecipeSource, RecipeStep
from apps.recipes.services import create_recipe

pytestmark = pytest.mark.django_db

LIST_URL = "/api/recipes/"


def detail_url(recipe):
    return f"{LIST_URL}{recipe.pk}/"


def client_for(user):
    api_client = APIClient()
    api_client.force_authenticate(user=user)
    return api_client


@pytest.fixture
def owner():
    return make_user("anna")


def build_payload(**changes):
    payload = {
        "title": "Борщ",
        "description": "Класичний червоний борщ",
        "servings": 4,
        "cook_time_minutes": 90,
        "ingredients": [
            {"name": "Буряк", "quantity": "300", "unit": "g"},
            {"name": "Сіль"},
        ],
        "steps": [{"text": "Зваріть бульйон."}, {"text": "Додайте буряк."}],
    }
    payload.update(changes)
    return payload


def make_recipe(user, title="Борщ", ingredients=(), steps=(), **fields):
    return create_recipe(
        user,
        title=title,
        ingredients=[{"name": name} for name in ingredients],
        steps=[{"text": text} for text in steps],
        **fields,
    )


def listed_titles(user, query=""):
    response = client_for(user).get(f"{LIST_URL}{query}")
    assert response.status_code == 200
    return [recipe["title"] for recipe in response.json()["results"]]


# --- creating and reading ---


def test_a_recipe_is_saved_with_ingredients_and_steps_in_order(owner):
    response = client_for(owner).post(LIST_URL, build_payload(), format="json")

    assert response.status_code == 201
    data = response.json()
    assert data["title"] == "Борщ"
    assert data["source"] == "own"
    assert [item["name"] for item in data["ingredients"]] == ["Буряк", "Сіль"]
    assert [item["position"] for item in data["ingredients"]] == [1, 2]
    assert data["ingredients"][0]["quantity"] == "300.000"
    assert data["ingredients"][1]["quantity"] is None
    assert [step["text"] for step in data["steps"]] == [
        "Зваріть бульйон.",
        "Додайте буряк.",
    ]
    assert Recipe.objects.get(pk=data["id"]).user == owner


def test_an_ingredient_can_link_to_the_catalog(owner):
    product = make_catalog_product(make_category())
    payload = build_payload(
        ingredients=[
            {
                "name": "Молоко",
                "catalog_product": str(product.pk),
                "quantity": "0.5",
                "unit": "l",
            }
        ]
    )

    response = client_for(owner).post(LIST_URL, payload, format="json")

    assert response.status_code == 201
    assert response.json()["ingredients"][0]["catalog_product"] == str(product.pk)


def test_a_recipe_from_the_chef_keeps_its_source(owner):
    payload = build_payload(source="chef")

    response = client_for(owner).post(LIST_URL, payload, format="json")

    assert response.json()["source"] == RecipeSource.CHEF


def test_a_recipe_needs_a_title(owner):
    response = client_for(owner).post(LIST_URL, {"servings": 2}, format="json")

    assert response.status_code == 400


def test_an_unknown_catalog_product_is_refused(owner):
    payload = build_payload(
        ingredients=[{"name": "Щось", "catalog_product": str(uuid.uuid4())}]
    )

    response = client_for(owner).post(LIST_URL, payload, format="json")

    assert response.status_code == 400


def test_an_amount_needs_a_unit(owner):
    payload = build_payload(ingredients=[{"name": "Буряк", "quantity": "300"}])

    response = client_for(owner).post(LIST_URL, payload, format="json")

    assert response.status_code == 400
    assert not Recipe.objects.exists()


def test_a_unit_needs_an_amount(owner):
    payload = build_payload(ingredients=[{"name": "Буряк", "unit": "g"}])

    response = client_for(owner).post(LIST_URL, payload, format="json")

    assert response.status_code == 400


def test_the_signed_out_cannot_use_recipes():
    assert APIClient().get(LIST_URL).status_code == 401


def test_a_recipe_is_shown_with_everything_in_it(owner):
    recipe = make_recipe(owner, ingredients=["Буряк"], steps=["Варіть."])

    response = client_for(owner).get(detail_url(recipe))

    assert response.status_code == 200
    assert response.json()["ingredients"][0]["name"] == "Буряк"
    assert response.json()["steps"][0]["text"] == "Варіть."


# --- calories of a serving ---


def test_a_serving_shows_its_calories_from_catalog_ingredients(owner):
    product = make_catalog_product(make_category())
    recipe = create_recipe(
        owner,
        title="Салат",
        servings=2,
        ingredients=[
            {
                "name": product.name,
                "catalog_product": product,
                "quantity": Decimal("200"),
                "unit": "g",
            }
        ],
    )
    expected = (Decimal(product.kcal_per_100g) * 2 / 2).quantize(Decimal("0.1"))

    detail = client_for(owner).get(detail_url(recipe)).json()
    listed = client_for(owner).get(LIST_URL).json()["results"][0]

    assert Decimal(detail["kcal_per_serving"]) == expected
    assert Decimal(listed["kcal_per_serving"]) == expected


def test_a_recipe_without_catalog_ingredients_has_no_calories(owner):
    recipe = make_recipe(owner, ingredients=["Сіль"])

    response = client_for(owner).get(detail_url(recipe))

    assert response.json()["kcal_per_serving"] is None


# --- only the owner ---


def test_a_stranger_cannot_see_a_recipe(owner):
    recipe = make_recipe(owner)

    response = client_for(make_user("petro")).get(detail_url(recipe))

    assert response.status_code == 404


def test_a_stranger_cannot_change_a_recipe(owner):
    recipe = make_recipe(owner)

    response = client_for(make_user("petro")).patch(
        detail_url(recipe), {"title": "Чужий"}, format="json"
    )

    assert response.status_code == 404
    recipe.refresh_from_db()
    assert recipe.title == "Борщ"


def test_a_stranger_cannot_delete_a_recipe(owner):
    recipe = make_recipe(owner)

    response = client_for(make_user("petro")).delete(detail_url(recipe))

    assert response.status_code == 404
    assert Recipe.objects.filter(pk=recipe.pk).exists()


def test_the_list_shows_only_my_recipes(owner):
    make_recipe(owner, title="Мій")
    make_recipe(make_user("petro"), title="Чужий")

    assert listed_titles(owner) == ["Мій"]


def test_a_recipe_of_a_fridge_member_is_still_private(owner):
    # Recipes belong to the person: sharing a fridge shares nothing here.
    fridge = create_fridge(owner, "Дача")
    recipe = make_recipe(owner)
    member = make_user("olga")
    FridgeMembership.objects.create(fridge=fridge, user=member)

    assert client_for(member).get(detail_url(recipe)).status_code == 404


# --- updating ---


def test_updating_replaces_ingredients_and_steps_in_one_request(owner):
    recipe = make_recipe(
        owner, ingredients=["Буряк", "Сіль"], steps=["Перший", "Другий", "Третій"]
    )
    payload = {
        "title": "Борщ з квасолею",
        "ingredients": [{"name": "Квасоля"}],
        "steps": [{"text": "Єдиний крок"}],
    }

    response = client_for(owner).patch(detail_url(recipe), payload, format="json")

    assert response.status_code == 200
    data = response.json()
    assert data["title"] == "Борщ з квасолею"
    assert [item["name"] for item in data["ingredients"]] == ["Квасоля"]
    assert [step["text"] for step in data["steps"]] == ["Єдиний крок"]
    assert RecipeIngredient.objects.filter(recipe=recipe).count() == 1
    assert RecipeStep.objects.filter(recipe=recipe).count() == 1


def test_updating_without_the_lists_keeps_them(owner):
    recipe = make_recipe(owner, ingredients=["Буряк"], steps=["Варіть."])

    response = client_for(owner).patch(
        detail_url(recipe), {"servings": 6}, format="json"
    )

    assert response.status_code == 200
    assert response.json()["servings"] == 6
    assert len(response.json()["ingredients"]) == 1
    assert len(response.json()["steps"]) == 1


def test_sending_empty_lists_clears_them(owner):
    recipe = make_recipe(owner, ingredients=["Буряк"], steps=["Варіть."])

    response = client_for(owner).patch(
        detail_url(recipe), {"ingredients": [], "steps": []}, format="json"
    )

    assert response.json()["ingredients"] == []
    assert response.json()["steps"] == []


def test_a_bad_ingredient_in_an_update_changes_nothing(owner):
    recipe = make_recipe(owner, ingredients=["Буряк"], steps=["Варіть."])

    response = client_for(owner).patch(
        detail_url(recipe),
        {"title": "Інший", "ingredients": [{"quantity": "1", "unit": "g"}]},
        format="json",
    )

    assert response.status_code == 400
    recipe.refresh_from_db()
    assert recipe.title == "Борщ"
    assert RecipeIngredient.objects.filter(recipe=recipe, name="Буряк").exists()


def test_a_step_without_text_is_refused_in_an_update(owner):
    recipe = make_recipe(owner, steps=["Варіть."])

    response = client_for(owner).patch(
        detail_url(recipe), {"steps": [{}]}, format="json"
    )

    assert response.status_code == 400


# --- deleting ---


def test_a_recipe_is_deleted_with_its_parts(owner):
    recipe = make_recipe(owner, ingredients=["Буряк"], steps=["Варіть."])

    response = client_for(owner).delete(detail_url(recipe))

    assert response.status_code == 204
    assert not Recipe.objects.exists()
    assert not RecipeIngredient.objects.exists()
    assert not RecipeStep.objects.exists()


# --- searching and filtering ---


def test_search_finds_a_recipe_by_title(owner):
    make_recipe(owner, title="Борщ")
    make_recipe(owner, title="Омлет")

    assert listed_titles(owner, "?search=борщ") == ["Борщ"]


def test_search_finds_a_recipe_by_ingredient(owner):
    make_recipe(owner, title="Борщ", ingredients=["Буряк"])
    make_recipe(owner, title="Омлет", ingredients=["Яйця"])

    assert listed_titles(owner, "?search=буря") == ["Борщ"]


def test_a_recipe_with_two_matching_ingredients_is_listed_once(owner):
    make_recipe(owner, title="Салат", ingredients=["Томат", "Томатна паста"])

    assert listed_titles(owner, "?search=томат") == ["Салат"]


def test_search_never_shows_somebody_elses_recipe(owner):
    make_recipe(make_user("petro"), title="Борщ")

    assert listed_titles(owner, "?search=борщ") == []


def test_the_list_can_be_filtered_by_source(owner):
    make_recipe(owner, title="Мій")
    make_recipe(owner, title="Від кухаря", source=RecipeSource.CHEF)

    assert listed_titles(owner, "?source=chef") == ["Від кухаря"]
    assert listed_titles(owner, "?source=own") == ["Мій"]


def test_an_unknown_source_is_refused(owner):
    response = client_for(owner).get(f"{LIST_URL}?source=other")

    assert response.status_code == 400


def test_the_list_is_the_newest_first(owner):
    make_recipe(owner, title="Перший")
    make_recipe(owner, title="Другий")

    assert listed_titles(owner) == ["Другий", "Перший"]
