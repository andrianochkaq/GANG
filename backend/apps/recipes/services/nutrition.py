"""Calories and macros of a recipe, worked out from its catalog ingredients.

Every ingredient that is linked to a catalog product and has an amount
that can be turned into grams counts. An ingredient that is not in the
catalog, has no amount («сіль за смаком»), or has an amount that cannot
be converted (a pack, a spoon of a product without density) is left out,
and the result is marked approximate. Nothing is ever guessed.

Numbers are rounded half up to 0.1 only at the end, from exact sums.
"""

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from apps.products.services.units import UnitConversionError, convert_quantity

NUTRIENT_STEP = Decimal("0.1")
GRAMS_PER_PORTION_BASE = Decimal(100)
ZERO = Decimal("0.0")


@dataclass(frozen=True)
class RecipeNutrition:
    """Nutrition of some servings of a recipe.

    ``grams`` is the weight of the counted ingredients only. When
    ``is_approximate`` is true, ``unknown_ingredients`` names the
    ingredients that were left out.
    """

    servings: Decimal
    grams: Decimal
    kcal: Decimal
    protein_g: Decimal
    fat_g: Decimal
    carbs_g: Decimal
    is_approximate: bool
    unknown_ingredients: tuple


def calculate_recipe_nutrition(recipe, servings=Decimal(1)):
    """The nutrition of ``servings`` servings of ``recipe``.

    One serving is the recipe's whole amount divided by ``recipe.servings``.
    """
    servings = Decimal(servings)
    totals = {"grams": ZERO, "kcal": ZERO, "protein": ZERO, "fat": ZERO, "carbs": ZERO}
    unknown_names = []
    ingredients = _get_ingredients(recipe)
    for ingredient in ingredients:
        grams = _get_ingredient_grams(ingredient)
        if grams is None:
            unknown_names.append(ingredient.name)
            continue
        product = ingredient.catalog_product
        totals["grams"] += grams
        totals["kcal"] += _scale(product.kcal_per_100g, grams)
        totals["protein"] += _scale(product.protein_per_100g, grams)
        totals["fat"] += _scale(product.fat_per_100g, grams)
        totals["carbs"] += _scale(product.carbs_per_100g, grams)
    share = servings / recipe.servings
    return RecipeNutrition(
        servings=servings,
        grams=_round(totals["grams"] * share),
        kcal=_round(totals["kcal"] * share),
        protein_g=_round(totals["protein"] * share),
        fat_g=_round(totals["fat"] * share),
        carbs_g=_round(totals["carbs"] * share),
        is_approximate=bool(unknown_names),
        unknown_ingredients=tuple(unknown_names),
    )


def _get_ingredients(recipe):
    """The ingredients with their catalog products.

    A list that prefetched them (with their catalog products) is used as it
    is, so a page of recipes needs no query for each recipe.
    """
    if "ingredients" in getattr(recipe, "_prefetched_objects_cache", {}):
        return recipe.ingredients.all()
    return recipe.ingredients.select_related("catalog_product")


def _get_ingredient_grams(ingredient):
    """Grams of an ingredient, or ``None`` when they cannot be known."""
    if ingredient.catalog_product is None or ingredient.quantity is None:
        return None
    try:
        return convert_quantity(
            ingredient.quantity, ingredient.unit, "g", ingredient.catalog_product
        )
    except UnitConversionError:
        return None


def _scale(per_100g, grams):
    return Decimal(per_100g) * grams / GRAMS_PER_PORTION_BASE


def _round(value):
    return value.quantize(NUTRIENT_STEP, rounding=ROUND_HALF_UP)
