from datetime import date
from decimal import Decimal

import pytest
from django.db import IntegrityError

from apps.accounts.models import UserProfile
from apps.nutrition.food import (
    FoodEntryNotFoundError,
    add_food_entry,
    calculate_food_amounts,
    delete_food_entry,
    list_food_entries,
    summarize_food_day,
    update_food_entry,
)
from apps.nutrition.models import FoodLog, FoodMeal
from apps.products.tests.factories import make_catalog_product, make_category, make_user

pytestmark = pytest.mark.django_db

DAY = date(2026, 6, 15)


@pytest.fixture
def user():
    return make_user("anna")


@pytest.fixture
def milk():
    return make_catalog_product(make_category("dairy", "Молочне"), name="Молоко")


def test_calculate_food_amounts_scales_the_values_per_100_g():
    amounts = calculate_food_amounts(
        Decimal("250"),
        Decimal("52.0"),
        Decimal("2.9"),
        Decimal("2.5"),
        Decimal("4.8"),
    )

    assert amounts.kcal == Decimal("130.0")
    assert amounts.protein_g == Decimal("7.3")
    assert amounts.fat_g == Decimal("6.3")
    assert amounts.carbs_g == Decimal("12.0")


def test_calculate_food_amounts_rounds_half_up_not_to_even():
    amounts = calculate_food_amounts(
        Decimal("50"), Decimal("0.1"), Decimal("0.5"), Decimal("0.3"), Decimal("0")
    )

    assert amounts.kcal == Decimal("0.1")
    assert amounts.protein_g == Decimal("0.3")
    assert amounts.fat_g == Decimal("0.2")


def test_a_catalog_entry_takes_its_name_and_values_from_the_catalog(user, milk):
    entry = add_food_entry(
        user,
        day=DAY,
        meal=FoodMeal.BREAKFAST,
        amount_g=Decimal("250"),
        catalog_product=milk,
    )

    assert entry.name == "Молоко"
    assert entry.catalog_product == milk
    assert entry.day == DAY
    assert entry.kcal_per_100g == Decimal("52.0")
    assert (entry.kcal, entry.protein_g, entry.fat_g, entry.carbs_g) == (
        Decimal("130.0"),
        Decimal("7.3"),
        Decimal("6.3"),
        Decimal("12.0"),
    )


def test_a_custom_entry_uses_the_values_it_was_given(user):
    entry = add_food_entry(
        user,
        day=DAY,
        meal=FoodMeal.LUNCH,
        amount_g=Decimal("300"),
        name="Борщ",
        kcal_per_100g=Decimal("45"),
        protein_per_100g=Decimal("1.5"),
    )

    assert entry.catalog_product is None
    assert entry.name == "Борщ"
    assert entry.kcal == Decimal("135.0")
    assert entry.protein_g == Decimal("4.5")
    assert entry.fat_g == Decimal("0.0")
    assert entry.carbs_g == Decimal("0.0")


def test_an_entry_without_a_day_is_for_today(user, milk):
    entry = add_food_entry(
        user, meal=FoodMeal.SNACK, amount_g=Decimal("100"), catalog_product=milk
    )

    assert entry.day is not None


def test_a_later_change_of_the_catalog_does_not_change_an_entry(user, milk):
    entry = add_food_entry(
        user,
        day=DAY,
        meal=FoodMeal.SNACK,
        amount_g=Decimal("100"),
        catalog_product=milk,
    )
    milk.kcal_per_100g = Decimal("90")
    milk.save()

    entry.refresh_from_db()

    assert entry.kcal == Decimal("52.0")


def test_an_entry_must_have_an_amount_above_zero(user):
    with pytest.raises(IntegrityError):
        FoodLog.objects.create(
            user=user,
            day=DAY,
            meal=FoodMeal.LUNCH,
            name="Нічого",
            amount_g=Decimal("0"),
            kcal_per_100g=0,
            protein_per_100g=0,
            fat_per_100g=0,
            carbs_per_100g=0,
            kcal=0,
            protein_g=0,
            fat_g=0,
            carbs_g=0,
        )


def test_update_food_entry_works_the_nutrition_out_again(user, milk):
    entry = add_food_entry(
        user,
        day=DAY,
        meal=FoodMeal.BREAKFAST,
        amount_g=Decimal("250"),
        catalog_product=milk,
    )
    milk.kcal_per_100g = Decimal("90")
    milk.save()

    update_food_entry(entry, amount_g=Decimal("100"), meal=FoodMeal.DINNER)
    entry.refresh_from_db()

    assert entry.meal == FoodMeal.DINNER
    assert entry.amount_g == Decimal("100.0")
    assert entry.kcal == Decimal("52.0")
    assert entry.protein_g == Decimal("2.9")


def test_update_food_entry_can_move_an_entry_to_another_day(user, milk):
    entry = add_food_entry(
        user,
        day=DAY,
        meal=FoodMeal.LUNCH,
        amount_g=Decimal("100"),
        catalog_product=milk,
    )

    update_food_entry(entry, day=date(2026, 6, 16))

    assert list(list_food_entries(user, DAY)) == []
    assert list(list_food_entries(user, date(2026, 6, 16))) == [entry]


def test_list_food_entries_filters_by_day_and_meal(user, milk):
    breakfast = add_food_entry(
        user,
        day=DAY,
        meal=FoodMeal.BREAKFAST,
        amount_g=Decimal("100"),
        catalog_product=milk,
    )
    add_food_entry(
        user,
        day=DAY,
        meal=FoodMeal.LUNCH,
        amount_g=Decimal("100"),
        catalog_product=milk,
    )
    add_food_entry(
        user,
        day=date(2026, 6, 16),
        meal=FoodMeal.BREAKFAST,
        amount_g=Decimal("100"),
        catalog_product=milk,
    )

    assert len(list_food_entries(user, DAY)) == 2
    assert list(list_food_entries(user, DAY, FoodMeal.BREAKFAST)) == [breakfast]


def test_only_the_owner_sees_the_entries(user, milk):
    add_food_entry(
        user,
        day=DAY,
        meal=FoodMeal.LUNCH,
        amount_g=Decimal("100"),
        catalog_product=milk,
    )

    assert len(list_food_entries(make_user("petro"), DAY)) == 0


def test_delete_food_entry_removes_it(user, milk):
    entry = add_food_entry(
        user,
        day=DAY,
        meal=FoodMeal.LUNCH,
        amount_g=Decimal("100"),
        catalog_product=milk,
    )

    delete_food_entry(user, entry.pk)

    assert FoodLog.objects.count() == 0


def test_delete_food_entry_cannot_remove_somebody_elses_entry(user, milk):
    entry = add_food_entry(
        user,
        day=DAY,
        meal=FoodMeal.LUNCH,
        amount_g=Decimal("100"),
        catalog_product=milk,
    )

    with pytest.raises(FoodEntryNotFoundError):
        delete_food_entry(make_user("petro"), entry.pk)

    assert FoodLog.objects.count() == 1


def test_the_daily_totals_equal_the_sum_of_the_entries(user, milk):
    amounts = ["250", "130", "33.3", "0.1", "75.5"]
    entries = [
        add_food_entry(
            user,
            day=DAY,
            meal=FoodMeal.BREAKFAST,
            amount_g=Decimal(amount),
            catalog_product=milk,
        )
        for amount in amounts
    ]

    summary = summarize_food_day(user, DAY)

    assert summary.totals.kcal == sum(entry.kcal for entry in entries)
    assert summary.totals.protein_g == sum(entry.protein_g for entry in entries)
    assert summary.totals.fat_g == sum(entry.fat_g for entry in entries)
    assert summary.totals.carbs_g == sum(entry.carbs_g for entry in entries)
    assert summary.totals.kcal > 0


def test_the_summary_adds_up_each_meal_and_lists_empty_ones(user, milk):
    add_food_entry(
        user,
        day=DAY,
        meal=FoodMeal.BREAKFAST,
        amount_g=Decimal("250"),
        catalog_product=milk,
    )
    add_food_entry(
        user,
        day=DAY,
        meal=FoodMeal.SNACK,
        amount_g=Decimal("100"),
        catalog_product=milk,
    )

    summary = summarize_food_day(user, DAY)

    assert list(summary.meals) == ["breakfast", "lunch", "dinner", "snack"]
    assert summary.meals["breakfast"].kcal == Decimal("130.0")
    assert summary.meals["snack"].kcal == Decimal("52.0")
    assert summary.meals["lunch"].kcal == Decimal("0.0")
    assert summary.totals.kcal == Decimal("182.0")


def test_the_summary_ignores_other_days_and_other_users(user, milk):
    add_food_entry(
        user,
        day=DAY,
        meal=FoodMeal.LUNCH,
        amount_g=Decimal("100"),
        catalog_product=milk,
    )
    add_food_entry(
        user,
        day=date(2026, 6, 16),
        meal=FoodMeal.LUNCH,
        amount_g=Decimal("100"),
        catalog_product=milk,
    )
    add_food_entry(
        make_user("petro"),
        day=DAY,
        meal=FoodMeal.LUNCH,
        amount_g=Decimal("100"),
        catalog_product=milk,
    )

    assert summarize_food_day(user, DAY).totals.kcal == Decimal("52.0")


def test_the_summary_compares_the_totals_with_the_goals(user, milk):
    UserProfile.objects.create(
        user=user,
        kcal_goal=2000,
        protein_goal_g=100,
        fat_goal_g=70,
        carbs_goal_g=250,
    )
    add_food_entry(
        user,
        day=DAY,
        meal=FoodMeal.LUNCH,
        amount_g=Decimal("250"),
        catalog_product=milk,
    )

    summary = summarize_food_day(user, DAY)

    assert summary.goals.kcal == 2000
    assert summary.remaining["kcal"] == Decimal("1870.0")
    assert summary.remaining["protein_g"] == Decimal("92.7")
    assert summary.remaining["fat_g"] == Decimal("63.7")
    assert summary.remaining["carbs_g"] == Decimal("238.0")


def test_the_remaining_is_negative_when_a_goal_is_passed(user):
    UserProfile.objects.create(user=user, kcal_goal=100)
    add_food_entry(
        user,
        day=DAY,
        meal=FoodMeal.DINNER,
        amount_g=Decimal("300"),
        name="Піца",
        kcal_per_100g=Decimal("270"),
    )

    assert summarize_food_day(user, DAY).remaining["kcal"] == Decimal("-710.0")


def test_a_goal_that_is_not_set_leaves_nothing_to_compare(user, milk):
    add_food_entry(
        user,
        day=DAY,
        meal=FoodMeal.LUNCH,
        amount_g=Decimal("100"),
        catalog_product=milk,
    )

    summary = summarize_food_day(user, DAY)

    assert summary.goals.kcal is None
    assert summary.remaining["kcal"] is None
