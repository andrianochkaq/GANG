"""Measurement hints for recipe ingredients, such as «5 г цукру ≈ 1 чайна ложка».

A hint comes only from a verified row of ``MeasurementConversion``; the AI
never supplies the numbers. An ingredient gets no hint (``None``) when

* its unit is not grams or kilograms,
* its name matches no catalog product with a conversion, or matches
  several different ones,
* the amount is too small (under half a spoon) or too large (over
  ``MAX_SPOONS`` spoons) to be worth a hint.

The spoon is the biggest one that fits the amount at least once (a
tablespoon, else a teaspoon), judged before rounding. The count is the amount divided by the
table's grams per spoon, rounded to the nearest half.
"""

from decimal import ROUND_HALF_UP, Decimal

from apps.products.models import MeasurementConversion

MAX_SPOONS = Decimal(20)
_HALF = Decimal("0.5")
_GRAMS_PER_UNIT = {"г": Decimal(1), "кг": Decimal(1000)}
_SPOON_FORMS = {
    # measure: (one, few, many, fraction)
    "tsp": ("чайна ложка", "чайні ложки", "чайних ложок", "чайної ложки"),
    "tbsp": ("столова ложка", "столові ложки", "столових ложок", "столової ложки"),
}


def add_ingredient_hints(recipe):
    """Return a copy of ``recipe`` whose ingredients carry a ``hint`` key."""
    conversions = _load_conversions_by_name()
    ingredients = [
        {
            **ingredient,
            "hint": build_ingredient_hint(
                ingredient["name"],
                ingredient.get("quantity"),
                ingredient.get("unit"),
                conversions,
            ),
        }
        for ingredient in recipe["ingredients"]
    ]
    return {**recipe, "ingredients": ingredients}


def build_ingredient_hint(name, quantity, unit, conversions=None):
    """Return the hint text for one ingredient, or ``None`` when none is verified."""
    if conversions is None:
        conversions = _load_conversions_by_name()
    grams = _get_grams(quantity, unit)
    rows = conversions.get(name.strip().casefold())
    if grams is None or not rows:
        return None
    spoon = _pick_spoon(grams, rows)
    if spoon is None:
        return None
    row, count = spoon
    return (
        f"{_format_number(grams)} г {row.name_genitive} ≈ "
        f"{_format_number(count)} {_pick_form(row.measure, count)}"
    )


def _load_conversions_by_name():
    """Map each lowercase product name or alias to its conversion rows."""
    products = {}
    for row in MeasurementConversion.objects.select_related("catalog_product"):
        products.setdefault(row.catalog_product_id, []).append(row)
    names = {}
    for rows in products.values():
        product = rows[0].catalog_product
        for name in [product.name, *product.aliases]:
            names.setdefault(name.casefold(), {})[product.pk] = rows
    # A name shared by several products is ambiguous: no hint for it.
    return {
        name: next(iter(candidates.values()))
        for name, candidates in names.items()
        if len(candidates) == 1
    }


def _get_grams(quantity, unit):
    if isinstance(quantity, bool) or not isinstance(quantity, int | float):
        return None
    if not isinstance(unit, str) or quantity <= 0:
        return None
    factor = _GRAMS_PER_UNIT.get(unit.strip().casefold())
    if factor is None:
        return None
    return Decimal(str(quantity)) * factor


def _pick_spoon(grams, rows):
    for row in sorted(rows, key=lambda item: item.grams_per_measure, reverse=True):
        count = _round_to_half(grams / row.grams_per_measure)
        if grams >= row.grams_per_measure and count <= MAX_SPOONS:
            return row, count
    smallest = min(rows, key=lambda item: item.grams_per_measure)
    count = _round_to_half(grams / smallest.grams_per_measure)
    if _HALF <= count <= MAX_SPOONS:
        return smallest, count
    return None


def _round_to_half(value):
    return (value / _HALF).quantize(Decimal(1), rounding=ROUND_HALF_UP) * _HALF


def _pick_form(measure, count):
    one, few, many, fraction = _SPOON_FORMS[measure]
    if count != count.to_integral_value():
        return fraction
    whole = int(count)
    if whole % 10 == 1 and whole % 100 != 11:
        return one
    if 2 <= whole % 10 <= 4 and not 12 <= whole % 100 <= 14:
        return few
    return many


def _format_number(value):
    """A number with a decimal comma and no trailing zeros."""
    text = format(value.normalize(), "f")
    return text.replace(".", ",")
