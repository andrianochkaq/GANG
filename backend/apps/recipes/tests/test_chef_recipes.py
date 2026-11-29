import uuid

import pytest
from rest_framework.test import APIClient

from apps.chef.models import ChefConversation, ChefMessage, ChefMessageRole
from apps.fridges.services import create_fridge
from apps.products.tests.factories import make_user
from apps.recipes.models import Recipe, RecipeSource
from apps.recipes.services import ChefRecipeNotFoundError, save_chef_recipe

pytestmark = pytest.mark.django_db

URL = "/api/recipes/from-chef/"


def build_card(**changes):
    card = {
        "title": "Млинці",
        "servings": 2,
        "minutes": 25,
        "ingredients": [
            {"name": "яйця", "quantity": 2, "unit": "шт", "in_fridge": True},
            {"name": "молоко", "quantity": 250.5, "unit": "мл", "in_fridge": True},
            {"name": "олія", "quantity": 2, "unit": "ст. л.", "in_fridge": False},
            {"name": "сіль", "quantity": None, "unit": None, "in_fridge": True},
        ],
        "steps": ["Змішайте яйця з молоком.", "Посмажте на сковороді."],
        "missing_items": ["олія"],
        "taste_warning": "Без цукру вийдуть прісними.",
        "kcal": 320,
        "protein_g": 12,
        "fat_g": 9.5,
        "carbs_g": 45,
    }
    card.update(changes)
    return card


def client_for(user):
    api_client = APIClient()
    api_client.force_authenticate(user=user)
    return api_client


@pytest.fixture
def owner():
    return make_user("anna")


@pytest.fixture
def stranger():
    return make_user("petro")


@pytest.fixture
def conversation(owner):
    return ChefConversation.objects.create(
        user=owner, fridge=create_fridge(owner, "Дача")
    )


def make_message(conversation, recipes, role=ChefMessageRole.ASSISTANT):
    return ChefMessage.objects.create(
        conversation=conversation, role=role, text="Ось ідеї", recipes=recipes
    )


@pytest.fixture
def message(conversation):
    return make_message(conversation, [build_card(), build_card(title="Омлет")])


def ingredients_of(recipe):
    return list(recipe.ingredients.values_list("name", "quantity", "unit", "position"))


# --- the service ---


def test_a_saved_recipe_has_the_ingredients_and_steps_of_the_card(owner, message):
    recipe, is_new = save_chef_recipe(owner, message.pk, 0)

    assert is_new
    assert recipe.title == "Млинці"
    assert recipe.source == RecipeSource.CHEF
    assert recipe.servings == 2
    assert recipe.cook_time_minutes == 25
    assert recipe.description == "Без цукру вийдуть прісними."
    assert list(recipe.steps.values_list("text", flat=True)) == [
        "Змішайте яйця з молоком.",
        "Посмажте на сковороді.",
    ]
    names = [name for name, *_ in ingredients_of(recipe)]
    assert names == ["яйця", "молоко", "олія, 2 ст. л.", "сіль"]


def test_known_units_become_real_units_and_amounts_keep_their_value(owner, message):
    recipe, _ = save_chef_recipe(owner, message.pk, 0)

    rows = ingredients_of(recipe)
    assert rows[0][1:] == (2, "pcs", 1)
    assert str(rows[1][1]) == "250.500"
    assert rows[1][2] == "ml"
    assert rows[3][1:3] == (None, "")


def test_an_unknown_unit_stays_in_the_name_without_an_amount(owner, message):
    recipe, _ = save_chef_recipe(owner, message.pk, 0)

    name, quantity, unit, _position = ingredients_of(recipe)[2]
    assert (quantity, unit) == (None, "")
    assert name == "олія, 2 ст. л."


def test_a_fraction_with_an_unknown_unit_gets_a_decimal_comma(owner, conversation):
    ingredient = {"name": "олія", "quantity": 1.5, "unit": "ст. л.", "in_fridge": True}
    message = make_message(conversation, [build_card(ingredients=[ingredient])])

    recipe, _ = save_chef_recipe(owner, message.pk, 0)

    assert ingredients_of(recipe)[0][0] == "олія, 1,5 ст. л."


def test_saving_the_same_recipe_twice_returns_the_first_copy(owner, message):
    first, first_is_new = save_chef_recipe(owner, message.pk, 0)
    second, second_is_new = save_chef_recipe(owner, message.pk, 0)

    assert first_is_new
    assert not second_is_new
    assert second.pk == first.pk
    assert Recipe.objects.count() == 1
    assert first.ingredients.count() == 4


def test_two_recipes_of_one_answer_are_saved_separately(owner, message):
    first, _ = save_chef_recipe(owner, message.pk, 0)
    second, _ = save_chef_recipe(owner, message.pk, 1)

    assert first.pk != second.pk
    assert second.title == "Омлет"


def test_a_long_cooking_time_is_left_out(owner, conversation):
    message = make_message(conversation, [build_card(minutes=5000)])

    recipe, _ = save_chef_recipe(owner, message.pk, 0)

    assert recipe.cook_time_minutes is None


def test_a_card_without_a_warning_gives_an_empty_description(owner, conversation):
    message = make_message(conversation, [build_card(taste_warning=None)])

    recipe, _ = save_chef_recipe(owner, message.pk, 0)

    assert recipe.description == ""


def test_a_recipe_survives_when_its_message_is_deleted(owner, message):
    recipe, _ = save_chef_recipe(owner, message.pk, 0)

    message.delete()

    recipe.refresh_from_db()
    assert recipe.chef_message is None


@pytest.mark.parametrize("recipe_index", [2, 99])
def test_a_number_beyond_the_recipes_is_not_found(owner, message, recipe_index):
    with pytest.raises(ChefRecipeNotFoundError):
        save_chef_recipe(owner, message.pk, recipe_index)


def test_a_broken_card_is_not_found(owner, conversation):
    message = make_message(conversation, [{"title": "Без частин"}])

    with pytest.raises(ChefRecipeNotFoundError):
        save_chef_recipe(owner, message.pk, 0)


def test_a_message_of_the_user_is_not_found(owner, conversation):
    message = make_message(conversation, [build_card()], role=ChefMessageRole.USER)

    with pytest.raises(ChefRecipeNotFoundError):
        save_chef_recipe(owner, message.pk, 0)


def test_somebody_elses_message_is_not_found(stranger, message):
    with pytest.raises(ChefRecipeNotFoundError):
        save_chef_recipe(stranger, message.pk, 0)


# --- the API ---


def test_saving_a_chef_recipe_returns_201_and_the_whole_recipe(owner, message):
    response = client_for(owner).post(
        URL, {"message": str(message.pk), "recipe_index": 0}, format="json"
    )

    assert response.status_code == 201
    data = response.json()
    assert data["title"] == "Млинці"
    assert data["source"] == "chef"
    assert len(data["ingredients"]) == 4
    assert [step["text"] for step in data["steps"]] == [
        "Змішайте яйця з молоком.",
        "Посмажте на сковороді.",
    ]


def test_saving_again_returns_200_with_the_same_recipe(owner, message):
    api_client = client_for(owner)
    body = {"message": str(message.pk), "recipe_index": 0}

    first = api_client.post(URL, body, format="json")
    second = api_client.post(URL, body, format="json")

    assert second.status_code == 200
    assert second.json()["id"] == first.json()["id"]
    assert Recipe.objects.count() == 1


def test_the_saved_recipe_is_in_the_journal(owner, message):
    api_client = client_for(owner)
    api_client.post(URL, {"message": str(message.pk), "recipe_index": 0}, format="json")

    response = api_client.get("/api/recipes/?source=chef")

    assert [recipe["title"] for recipe in response.json()["results"]] == ["Млинці"]


def test_somebody_elses_message_is_404(stranger, message):
    response = client_for(stranger).post(
        URL, {"message": str(message.pk), "recipe_index": 0}, format="json"
    )

    assert response.status_code == 404
    assert response.data["code"] == "recipe_not_found"
    assert not Recipe.objects.exists()


def test_an_unknown_message_is_404(owner):
    response = client_for(owner).post(
        URL, {"message": str(uuid.uuid4()), "recipe_index": 0}, format="json"
    )

    assert response.status_code == 404


def test_a_missing_number_is_400(owner, message):
    response = client_for(owner).post(URL, {"message": str(message.pk)}, format="json")

    assert response.status_code == 400


def test_a_signed_out_request_is_rejected(message):
    response = APIClient().post(
        URL, {"message": str(message.pk), "recipe_index": 0}, format="json"
    )

    assert response.status_code == 401
