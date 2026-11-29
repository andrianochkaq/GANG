import pytest

from apps.products.tests.factories import make_user
from apps.recipes.models import RecipeIngredient
from apps.recipes.services import create_recipe, update_recipe

pytestmark = pytest.mark.django_db


def test_positions_follow_the_order_given():
    recipe = create_recipe(
        make_user("anna"),
        title="Борщ",
        ingredients=[{"name": "Перший"}, {"name": "Другий"}],
        steps=[{"text": "А"}, {"text": "Б"}],
    )

    assert list(recipe.ingredients.values_list("name", "position")) == [
        ("Перший", 1),
        ("Другий", 2),
    ]
    assert list(recipe.steps.values_list("text", "position")) == [("А", 1), ("Б", 2)]


def test_replacing_ingredients_starts_the_numbering_again():
    recipe = create_recipe(
        make_user("anna"),
        title="Борщ",
        ingredients=[{"name": "Старий"}, {"name": "Ще старий"}],
    )

    update_recipe(recipe, ingredients=[{"name": "Новий"}])

    assert list(RecipeIngredient.objects.values_list("name", "position")) == [
        ("Новий", 1)
    ]


def test_a_recipe_without_parts_is_allowed():
    recipe = create_recipe(make_user("anna"), title="Порожній")

    assert not recipe.ingredients.exists()
    assert not recipe.steps.exists()
