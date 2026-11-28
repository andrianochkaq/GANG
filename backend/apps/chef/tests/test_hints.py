from decimal import Decimal

import pytest

from apps.chef.services.hints import add_ingredient_hints, build_ingredient_hint
from apps.products.models import MeasureUnit, MeasurementConversion
from apps.products.tests.factories import make_catalog_product, make_category

pytestmark = pytest.mark.django_db


def add_conversion(product, genitive, measure, grams):
    return MeasurementConversion.objects.create(
        catalog_product=product,
        name_genitive=genitive,
        measure=measure,
        grams_per_measure=Decimal(grams),
        source="Test table",
    )


@pytest.fixture
def sugar():
    category = make_category("sauces-spices", "Соуси та спеції")
    product = make_catalog_product(category, "Цукор білий", "g", aliases=["цукор"])
    add_conversion(product, "цукру", MeasureUnit.TEASPOON, "5.0")
    add_conversion(product, "цукру", MeasureUnit.TABLESPOON, "25.0")
    return product


def test_hint_matches_the_table_for_one_teaspoon(sugar):
    assert build_ingredient_hint("цукор", 5, "г") == "5 г цукру ≈ 1 чайна ложка"


def test_name_and_alias_are_matched_ignoring_case(sugar):
    expected = "5 г цукру ≈ 1 чайна ложка"

    assert build_ingredient_hint("Цукор білий", 5, "г") == expected
    assert build_ingredient_hint(" ЦУКОР ", 5, "г") == expected


def test_the_biggest_spoon_that_fits_is_used(sugar):
    assert build_ingredient_hint("цукор", 50, "г") == "50 г цукру ≈ 2 столові ложки"


def test_count_is_rounded_to_half_and_uses_a_decimal_comma(sugar):
    assert build_ingredient_hint("цукор", 7.5, "г") == "7,5 г цукру ≈ 1,5 чайної ложки"


@pytest.mark.parametrize(
    ("grams", "form"),
    [(5, "1 чайна ложка"), (10, "2 чайні ложки"), (20, "4 чайні ложки")],
)
def test_ukrainian_plural_of_the_spoon(sugar, grams, form):
    assert build_ingredient_hint("цукор", grams, "г").endswith(form)


def test_many_teaspoons_use_the_genitive_plural():
    product = make_catalog_product(make_category(), "Сіль кухонна", "g")
    add_conversion(product, "солі", MeasureUnit.TEASPOON, "1.0")

    assert build_ingredient_hint("сіль кухонна", 5, "г").endswith("5 чайних ложок")
    assert build_ingredient_hint("сіль кухонна", 11, "г").endswith("11 чайних ложок")


def test_kilograms_are_shown_as_grams(sugar):
    assert build_ingredient_hint("цукор", 0.01, "кг") == "10 г цукру ≈ 2 чайні ложки"


def test_product_without_a_conversion_has_no_hint(sugar):
    make_catalog_product(make_category("grains", "Крупи"), "Гречка", "g")

    assert build_ingredient_hint("гречка", 5, "г") is None
    assert build_ingredient_hint("щось невідоме", 5, "г") is None


@pytest.mark.parametrize(
    ("quantity", "unit"),
    [
        (2, "шт"),
        (200, "мл"),
        (5, None),
        (None, "г"),
        (0, "г"),
        (-5, "г"),
        (True, "г"),
        ("5", "г"),
        (1, "г"),
        (1000, "г"),
    ],
)
def test_no_hint_when_the_amount_cannot_be_checked(sugar, quantity, unit):
    assert build_ingredient_hint("цукор", quantity, unit) is None


def test_name_shared_by_two_products_has_no_hint(sugar):
    other = make_catalog_product(
        make_category("sweets", "Солодощі"),
        "Цукор тростинний",
        "g",
        aliases=["цукор"],
    )
    add_conversion(other, "цукру", MeasureUnit.TEASPOON, "4.0")

    assert build_ingredient_hint("цукор", 5, "г") is None
    assert build_ingredient_hint("цукор білий", 5, "г") == "5 г цукру ≈ 1 чайна ложка"


def test_add_hints_copies_the_recipe_and_marks_every_ingredient(sugar):
    recipe = {
        "title": "Млинці",
        "ingredients": [
            {"name": "цукор", "quantity": 5, "unit": "г", "in_fridge": False},
            {"name": "яйця", "quantity": 2, "unit": "шт", "in_fridge": True},
        ],
    }

    result = add_ingredient_hints(recipe)

    assert [item["hint"] for item in result["ingredients"]] == [
        "5 г цукру ≈ 1 чайна ложка",
        None,
    ]
    assert "hint" not in recipe["ingredients"][0]
    assert result["title"] == "Млинці"
