from decimal import Decimal

import pytest

from apps.products.tests.factories import make_catalog_product, make_category, make_user
from apps.recipes.services import create_recipe
from apps.recipes.services.nutrition import calculate_recipe_nutrition

pytestmark = pytest.mark.django_db


@pytest.fixture
def user():
    return make_user("anna")


@pytest.fixture
def category():
    return make_category("dairy", "Молочне")


@pytest.fixture
def flour(category):
    return make_catalog_product(category, name="Борошно", unit="g")


@pytest.fixture
def milk(category):
    return make_catalog_product(
        category, name="Молоко", unit="ml", density_g_per_ml=Decimal("1.030")
    )


def test_the_nutrition_is_counted_per_serving(user, flour):
    recipe = create_recipe(
        user,
        title="Млинці",
        servings=2,
        ingredients=[
            {
                "name": "Борошно",
                "catalog_product": flour,
                "quantity": Decimal("200"),
                "unit": "g",
            }
        ],
    )

    nutrition = calculate_recipe_nutrition(recipe)

    assert nutrition.grams == Decimal("100.0")
    assert nutrition.kcal == Decimal("52.0")
    assert nutrition.protein_g == Decimal("2.9")
    assert nutrition.fat_g == Decimal("2.5")
    assert nutrition.carbs_g == Decimal("4.8")
    assert nutrition.is_approximate is False
    assert nutrition.unknown_ingredients == ()


def test_units_are_turned_into_grams(user, flour, milk):
    recipe = create_recipe(
        user,
        title="Тісто",
        servings=1,
        ingredients=[
            {
                "name": "Борошно",
                "catalog_product": flour,
                "quantity": Decimal("0.5"),
                "unit": "kg",
            },
            {
                "name": "Молоко",
                "catalog_product": milk,
                "quantity": Decimal("100"),
                "unit": "ml",
            },
        ],
    )

    nutrition = calculate_recipe_nutrition(recipe)

    assert nutrition.grams == Decimal("603.0")
    assert nutrition.kcal == Decimal("313.6")


def test_an_ingredient_outside_the_catalog_makes_the_value_approximate(user, flour):
    recipe = create_recipe(
        user,
        title="Млинці",
        servings=1,
        ingredients=[
            {
                "name": "Борошно",
                "catalog_product": flour,
                "quantity": Decimal("100"),
                "unit": "g",
            },
            {"name": "Секретний соус", "quantity": Decimal("50"), "unit": "g"},
        ],
    )

    nutrition = calculate_recipe_nutrition(recipe)

    assert nutrition.is_approximate is True
    assert nutrition.unknown_ingredients == ("Секретний соус",)
    assert nutrition.kcal == Decimal("52.0")


@pytest.mark.parametrize(
    ("quantity", "unit"),
    [(None, ""), (Decimal("1"), "pack"), (Decimal("100"), "ml")],
)
def test_an_amount_that_cannot_be_counted_makes_the_value_approximate(
    user, flour, quantity, unit
):
    recipe = create_recipe(
        user,
        title="Млинці",
        ingredients=[
            {
                "name": "Борошно",
                "catalog_product": flour,
                "quantity": quantity,
                "unit": unit,
            }
        ],
    )

    nutrition = calculate_recipe_nutrition(recipe)

    assert nutrition.is_approximate is True
    assert nutrition.kcal == Decimal("0.0")


def test_several_servings_scale_the_result(user, flour):
    recipe = create_recipe(
        user,
        title="Млинці",
        servings=4,
        ingredients=[
            {
                "name": "Борошно",
                "catalog_product": flour,
                "quantity": Decimal("400"),
                "unit": "g",
            }
        ],
    )

    nutrition = calculate_recipe_nutrition(recipe, Decimal("1.5"))

    assert nutrition.servings == Decimal("1.5")
    assert nutrition.grams == Decimal("150.0")
    assert nutrition.kcal == Decimal("78.0")
