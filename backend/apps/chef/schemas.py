"""The shape of the Chef's answer, and the check that enforces it.

The model must answer with one JSON object

    {"text": "...", "recipes": [Recipe, ...]}

where a recipe is

    {"title": "Млинці", "servings": 2, "minutes": 25,
     "ingredients": [{"name": "яйця", "quantity": 2, "unit": "шт",
                      "in_fridge": true}],
     "steps": ["..."],
     "missing_items": ["цукор"],
     "taste_warning": "Без цукру вийдуть прісними." | null,
     "kcal": 320, "protein_g": 12, "fat_g": 9.5, "carbs_g": 45}

``kcal`` and the macros are for one serving. ``read_recipe`` returns a
clean copy with only these fields, or ``None`` when something is wrong.
Every ingredient that is not in the fridge is listed in ``missing_items``
even when the model forgot to list it.
"""

MAX_RECIPES = 3
MAX_INGREDIENTS = 40
MAX_STEPS = 30
MAX_TITLE_LENGTH = 120
MAX_LINE_LENGTH = 500
MAX_SERVINGS = 50


def read_recipes(value):
    """Return the clean recipes of ``value``, or ``None`` when any is wrong."""
    if not isinstance(value, list) or len(value) > MAX_RECIPES:
        return None
    recipes = [read_recipe(recipe) for recipe in value]
    if any(recipe is None for recipe in recipes):
        return None
    return recipes


def read_recipe(recipe):
    """Return the clean copy of one recipe, or ``None`` when it is wrong."""
    if not isinstance(recipe, dict):
        return None
    title = _read_line(recipe.get("title"), MAX_TITLE_LENGTH)
    ingredients = _read_items(
        recipe.get("ingredients"), MAX_INGREDIENTS, _read_ingredient
    )
    steps = _read_items(
        recipe.get("steps"),
        MAX_STEPS,
        lambda step: _read_line(step, MAX_LINE_LENGTH),
    )
    missing_items = _read_missing_items(recipe.get("missing_items"), ingredients)
    taste_warning = _read_taste_warning(recipe.get("taste_warning"))
    if None in (title, ingredients, steps, missing_items):
        return None
    if not ingredients or not steps:
        return None
    if taste_warning is False:
        return None
    servings = recipe.get("servings")
    minutes = recipe.get("minutes")
    kcal = recipe.get("kcal")
    macros = [recipe.get(key) for key in ("protein_g", "fat_g", "carbs_g")]
    if not (_is_positive_whole_number(servings) and servings <= MAX_SERVINGS):
        return None
    if not _is_positive_whole_number(minutes):
        return None
    if not all(_is_non_negative_number(value) for value in [kcal, *macros]):
        return None
    return {
        "title": title,
        "servings": servings,
        "minutes": minutes,
        "ingredients": ingredients,
        "steps": steps,
        "missing_items": missing_items,
        "taste_warning": taste_warning,
        "kcal": kcal,
        "protein_g": macros[0],
        "fat_g": macros[1],
        "carbs_g": macros[2],
    }


def _read_ingredient(entry):
    if not isinstance(entry, dict):
        return None
    name = _read_line(entry.get("name"), MAX_TITLE_LENGTH)
    quantity = entry.get("quantity")
    unit = entry.get("unit")
    is_in_fridge = entry.get("in_fridge")
    if name is None or not isinstance(is_in_fridge, bool):
        return None
    if quantity is not None and not _is_non_negative_number(quantity):
        return None
    if unit is not None and _read_line(unit, MAX_TITLE_LENGTH) is None:
        return None
    return {
        "name": name,
        "quantity": quantity,
        "unit": unit,
        "in_fridge": is_in_fridge,
    }


def _read_missing_items(value, ingredients):
    """The listed missing items plus every ingredient not in the fridge."""
    if ingredients is None:
        return None
    listed = [] if value is None else value
    names = _read_items(listed, MAX_INGREDIENTS, _read_name)
    if names is None:
        return None
    missing = list(names)
    known = {name.casefold() for name in missing}
    for ingredient in ingredients:
        name = ingredient["name"]
        if not ingredient["in_fridge"] and name.casefold() not in known:
            missing.append(name)
            known.add(name.casefold())
    return missing


def _read_name(value):
    return _read_line(value, MAX_TITLE_LENGTH)


def _read_taste_warning(value):
    """``None`` for no warning, the text, or ``False`` when it is wrong."""
    if value is None:
        return None
    if isinstance(value, str) and not value.strip():
        return None
    line = _read_line(value, MAX_LINE_LENGTH)
    return False if line is None else line


def _read_items(value, max_length, read_one):
    """Read every entry of a list; ``None`` when the list or an entry is wrong."""
    if not isinstance(value, list) or len(value) > max_length:
        return None
    items = [read_one(entry) for entry in value]
    if None in items:
        return None
    return items


def _read_line(value, max_length):
    if not isinstance(value, str):
        return None
    value = value.strip()
    return value if value and len(value) <= max_length else None


def _is_number(value):
    return isinstance(value, int | float) and not isinstance(value, bool)


def _is_non_negative_number(value):
    return _is_number(value) and value >= 0


def _is_positive_whole_number(value):
    return isinstance(value, int) and not isinstance(value, bool) and value > 0
