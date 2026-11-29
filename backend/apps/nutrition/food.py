"""Food log: add, change and list entries, and the day's summary.

An entry is a catalog product or a custom name, eaten in grams at a meal
of a day. Its nutrition is worked out once, from the values per 100 g, and
rounded half up to 0.1; the day's totals are the sums of those rounded
numbers, so they equal the sum of the entries exactly. Totals are compared
with the goals of the user's ``UserProfile`` (a goal that is not set stays
empty, and nothing is left to compare).

A recipe entry is a recipe and a number of servings. Its nutrition comes
from ``apps.recipes.services.nutrition``; when some ingredients are not in
the catalog, the entry is marked approximate.
"""

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from django.utils import timezone

from apps.accounts.models import UserProfile
from apps.products.models import MAX_KCAL_PER_100G, MAX_NUTRIENT_GRAMS_PER_100G
from apps.recipes.services.nutrition import calculate_recipe_nutrition

from .models import MIN_FOOD_AMOUNT_G, FoodLog, FoodMeal
from .water import get_local_date

NUTRIENT_STEP = Decimal("0.1")
GRAMS_PER_PORTION_BASE = Decimal(100)
ZERO = Decimal("0.0")


class FoodEntryNotFoundError(Exception):
    """The entry does not exist or belongs to somebody else."""


class RecipeNutritionUnknownError(Exception):
    """No ingredient of the recipe is in the catalog, so nothing can be counted."""


class RecipeEntryAmountError(Exception):
    """The weight of a recipe entry cannot be set; it follows the servings."""


@dataclass(frozen=True)
class FoodAmounts:
    """Calories and grams of protein, fat and carbohydrates."""

    kcal: Decimal
    protein_g: Decimal
    fat_g: Decimal
    carbs_g: Decimal


@dataclass(frozen=True)
class FoodGoals:
    """The daily goals of a profile; ``None`` for a goal that is not set."""

    kcal: int | None
    protein_g: int | None
    fat_g: int | None
    carbs_g: int | None


@dataclass(frozen=True)
class FoodDaySummary:
    """A day's food: totals, totals per meal, the goals and what is left."""

    day: object
    totals: FoodAmounts
    meals: dict
    goals: FoodGoals
    remaining: dict


def calculate_food_amounts(
    amount_g, kcal_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g
):
    """The nutrition of ``amount_g`` grams, each number rounded half up to 0.1."""
    return FoodAmounts(
        kcal=_scale(kcal_per_100g, amount_g),
        protein_g=_scale(protein_per_100g, amount_g),
        fat_g=_scale(fat_per_100g, amount_g),
        carbs_g=_scale(carbs_per_100g, amount_g),
    )


def add_food_entry(
    user,
    *,
    meal,
    amount_g,
    day=None,
    catalog_product=None,
    name="",
    kcal_per_100g=None,
    protein_per_100g=ZERO,
    fat_per_100g=ZERO,
    carbs_per_100g=ZERO,
):
    """Record food eaten by ``user``; return the ``FoodLog``.

    Give a ``catalog_product`` (its name and values per 100 g are used) or
    a custom ``name`` with its ``kcal_per_100g`` (protein, fat and carbs
    per 100 g default to 0). ``day`` defaults to today.
    """
    if catalog_product is not None:
        name = catalog_product.name
        kcal_per_100g = catalog_product.kcal_per_100g
        protein_per_100g = catalog_product.protein_per_100g
        fat_per_100g = catalog_product.fat_per_100g
        carbs_per_100g = catalog_product.carbs_per_100g
    amounts = calculate_food_amounts(
        amount_g, kcal_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g
    )
    return FoodLog.objects.create(
        user=user,
        day=day or get_local_date(timezone.now()),
        meal=meal,
        catalog_product=catalog_product,
        name=name,
        amount_g=amount_g,
        kcal_per_100g=kcal_per_100g,
        protein_per_100g=protein_per_100g,
        fat_per_100g=fat_per_100g,
        carbs_per_100g=carbs_per_100g,
        kcal=amounts.kcal,
        protein_g=amounts.protein_g,
        fat_g=amounts.fat_g,
        carbs_g=amounts.carbs_g,
    )


def add_recipe_food_entry(user, *, recipe, servings, meal, day=None):
    """Record ``servings`` servings of ``recipe`` eaten by ``user``.

    The recipe must be the user's. Raises ``RecipeNutritionUnknownError``
    when no ingredient could be counted.
    """
    servings = Decimal(servings)
    nutrition = calculate_recipe_nutrition(recipe, servings)
    if nutrition.grams < MIN_FOOD_AMOUNT_G:
        raise RecipeNutritionUnknownError(str(recipe.pk))
    return FoodLog.objects.create(
        user=user,
        day=day or get_local_date(timezone.now()),
        meal=meal,
        recipe=recipe,
        servings=servings,
        is_approximate=nutrition.is_approximate,
        name=recipe.title[:120],
        amount_g=nutrition.grams,
        kcal_per_100g=_get_per_100g(nutrition.kcal, nutrition.grams, MAX_KCAL_PER_100G),
        protein_per_100g=_get_per_100g(
            nutrition.protein_g, nutrition.grams, MAX_NUTRIENT_GRAMS_PER_100G
        ),
        fat_per_100g=_get_per_100g(
            nutrition.fat_g, nutrition.grams, MAX_NUTRIENT_GRAMS_PER_100G
        ),
        carbs_per_100g=_get_per_100g(
            nutrition.carbs_g, nutrition.grams, MAX_NUTRIENT_GRAMS_PER_100G
        ),
        kcal=nutrition.kcal,
        protein_g=nutrition.protein_g,
        fat_g=nutrition.fat_g,
        carbs_g=nutrition.carbs_g,
    )


def update_food_entry(entry, *, meal=None, amount_g=None, day=None):
    """Change the meal, the day or the amount of an entry; return it.

    A new amount is worked out again from the values per 100 g that the
    entry already keeps. The weight of a recipe entry cannot change (delete
    it and add the recipe again with the servings you want).
    """
    if amount_g is not None and entry.recipe_id is not None:
        raise RecipeEntryAmountError(str(entry.pk))
    if meal is not None:
        entry.meal = meal
    if day is not None:
        entry.day = day
    if amount_g is not None:
        entry.amount_g = amount_g
        amounts = calculate_food_amounts(
            amount_g,
            entry.kcal_per_100g,
            entry.protein_per_100g,
            entry.fat_per_100g,
            entry.carbs_per_100g,
        )
        entry.kcal = amounts.kcal
        entry.protein_g = amounts.protein_g
        entry.fat_g = amounts.fat_g
        entry.carbs_g = amounts.carbs_g
    entry.save()
    return entry


def delete_food_entry(user, entry_id):
    """Remove one of the user's entries."""
    deleted_count, _details = FoodLog.objects.filter(user=user, pk=entry_id).delete()
    if deleted_count == 0:
        raise FoodEntryNotFoundError(str(entry_id))


def list_food_entries(user, day, meal=None):
    """The entries of ``day``, optionally of one meal, in the order they were made."""
    entries = FoodLog.objects.filter(user=user, day=day)
    if meal is not None:
        entries = entries.filter(meal=meal)
    return entries.order_by("created_at", "id")


def summarize_food_day(user, day=None):
    """Totals of ``day`` (today by default) against the user's goals."""
    day = day or get_local_date(timezone.now())
    entries = list(list_food_entries(user, day))
    meals = {
        meal.value: _sum_amounts([entry for entry in entries if entry.meal == meal])
        for meal in FoodMeal
    }
    totals = _sum_amounts(entries)
    profile, _is_created = UserProfile.objects.get_or_create(user=user)
    goals = FoodGoals(
        kcal=profile.kcal_goal,
        protein_g=profile.protein_goal_g,
        fat_g=profile.fat_goal_g,
        carbs_g=profile.carbs_goal_g,
    )
    return FoodDaySummary(
        day=day,
        totals=totals,
        meals=meals,
        goals=goals,
        remaining=_calculate_remaining(totals, goals),
    )


def _get_per_100g(amount, grams, maximum):
    """Nutrition per 100 g kept with a recipe entry, within the field's range."""
    value = amount * GRAMS_PER_PORTION_BASE / grams
    return min(value.quantize(NUTRIENT_STEP, rounding=ROUND_HALF_UP), Decimal(maximum))


def _scale(per_100g, amount_g):
    value = Decimal(per_100g) * Decimal(amount_g) / GRAMS_PER_PORTION_BASE
    return value.quantize(NUTRIENT_STEP, rounding=ROUND_HALF_UP)


def _sum_amounts(entries):
    return FoodAmounts(
        kcal=_sum_field(entries, "kcal"),
        protein_g=_sum_field(entries, "protein_g"),
        fat_g=_sum_field(entries, "fat_g"),
        carbs_g=_sum_field(entries, "carbs_g"),
    )


def _sum_field(entries, field_name):
    total = sum((getattr(entry, field_name) for entry in entries), ZERO)
    return total.quantize(NUTRIENT_STEP)


def _calculate_remaining(totals, goals):
    """Goal minus total for each number; negative when the goal is passed."""
    return {
        name: _subtract(getattr(goals, name), getattr(totals, name))
        for name in ("kcal", "protein_g", "fat_g", "carbs_g")
    }


def _subtract(goal, total):
    if goal is None:
        return None
    return (Decimal(goal) - total).quantize(NUTRIENT_STEP)
