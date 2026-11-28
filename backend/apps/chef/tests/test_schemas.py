import pytest

from apps.chef.schemas import read_recipe, read_recipes
from apps.chef.tests.test_replies import GOOD_RECIPE, PANCAKES


def test_a_whole_recipe_is_kept_as_it_is():
    assert read_recipe(PANCAKES) == PANCAKES


def test_unknown_fields_are_dropped():
    assert read_recipe({**GOOD_RECIPE, "calories": 900}) == GOOD_RECIPE


def test_an_empty_taste_warning_means_no_warning():
    recipe = read_recipe({**GOOD_RECIPE, "taste_warning": "  "})

    assert recipe["taste_warning"] is None


def test_an_ingredient_not_in_the_fridge_is_added_to_the_missing_items():
    recipe = read_recipe({**PANCAKES, "missing_items": []})

    assert recipe["missing_items"] == ["цукор"]


def test_a_missing_item_is_not_listed_twice():
    recipe = read_recipe({**PANCAKES, "missing_items": ["Цукор"]})

    assert recipe["missing_items"] == ["Цукор"]


def test_missing_items_may_be_left_out():
    data = {key: value for key, value in GOOD_RECIPE.items() if key != "missing_items"}

    assert read_recipe(data)["missing_items"] == []


def test_an_ingredient_may_have_no_quantity_and_no_unit():
    ingredient = {"name": "сіль", "quantity": None, "unit": None, "in_fridge": True}

    recipe = read_recipe({**GOOD_RECIPE, "ingredients": [ingredient]})

    assert recipe["ingredients"] == [ingredient]


@pytest.mark.parametrize(
    "change",
    [
        {"title": ""},
        {"servings": 0},
        {"servings": 51},
        {"servings": 1.5},
        {"minutes": None},
        {"minutes": True},
        {"ingredients": []},
        {"ingredients": [{"name": "яйця", "quantity": 3, "unit": "шт"}]},
        {"ingredients": [{"name": "яйця", "in_fridge": "yes"}]},
        {"ingredients": [{"name": "яйця", "quantity": -1, "in_fridge": True}]},
        {"steps": []},
        {"steps": ["", "Смаж."]},
        {"missing_items": "цукор"},
        {"missing_items": [""]},
        {"taste_warning": 5},
        {"kcal": None},
        {"kcal": -1},
        {"protein_g": "12"},
        {"fat_g": None},
        {"carbs_g": True},
    ],
)
def test_a_wrong_recipe_is_rejected(change):
    assert read_recipe({**GOOD_RECIPE, **change}) is None


def test_a_recipe_must_be_an_object():
    assert read_recipe("млинці") is None


def test_read_recipes_accepts_up_to_three():
    assert read_recipes([GOOD_RECIPE] * 3) == [GOOD_RECIPE] * 3
    assert read_recipes([]) == []


@pytest.mark.parametrize("value", ["none", [GOOD_RECIPE] * 4, [GOOD_RECIPE, "x"]])
def test_read_recipes_rejects_a_wrong_list(value):
    assert read_recipes(value) is None
