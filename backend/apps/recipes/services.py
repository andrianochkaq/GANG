"""Writing a recipe together with its ingredients and steps."""

from decimal import Decimal

from django.db import IntegrityError, transaction

from apps.chef.models import ChefMessage, ChefMessageRole
from apps.chef.schemas import read_recipe
from apps.fridges.models import Fridge
from apps.products.models import ProductUnit

from .models import (
    MAX_COOK_TIME_MINUTES,
    Recipe,
    RecipeIngredient,
    RecipeSource,
    RecipeStep,
)

MAX_NAME_LENGTH = 120
MIN_QUANTITY = Decimal("0.001")


@transaction.atomic
def create_recipe(user, *, ingredients=(), steps=(), **fields):
    """Save a new recipe of ``user`` with its ingredients and steps in order."""
    recipe = Recipe.objects.create(user=user, **fields)
    _write_ingredients(recipe, ingredients)
    _write_steps(recipe, steps)
    return recipe


@transaction.atomic
def update_recipe(recipe, *, ingredients=None, steps=None, **fields):
    """Change a recipe; a list that is given replaces the old one entirely.

    ``None`` leaves ingredients or steps as they are; an empty list clears
    them.
    """
    for field_name, value in fields.items():
        setattr(recipe, field_name, value)
    recipe.save()
    if ingredients is not None:
        recipe.ingredients.all().delete()
        _write_ingredients(recipe, ingredients)
    if steps is not None:
        recipe.steps.all().delete()
        _write_steps(recipe, steps)
    return recipe


def _write_ingredients(recipe, ingredients):
    RecipeIngredient.objects.bulk_create(
        RecipeIngredient(recipe=recipe, position=position, **ingredient)
        for position, ingredient in enumerate(ingredients, start=1)
    )


def _write_steps(recipe, steps):
    RecipeStep.objects.bulk_create(
        RecipeStep(recipe=recipe, position=position, **step)
        for position, step in enumerate(steps, start=1)
    )


class ChefRecipeNotFoundError(Exception):
    """The message is not the user's Chef answer, or has no such recipe."""


@transaction.atomic
def save_chef_recipe(user, message_id, recipe_index):
    """Copy a recipe of a Chef answer into the journal of ``user``.

    Returns ``(recipe, is_new)``. The copy has the card's ingredients and
    steps in the same order. Saving the same card again returns the first
    copy and changes nothing.
    """
    message = _find_chef_message(user, message_id)
    card = _read_chef_card(message, recipe_index)
    existing = _find_saved_chef_recipe(user, message, recipe_index)
    if existing is not None:
        return existing, False
    try:
        with transaction.atomic():
            recipe = create_recipe(
                user,
                title=card["title"],
                description=card["taste_warning"] or "",
                servings=card["servings"],
                cook_time_minutes=_read_cook_time(card["minutes"]),
                source=RecipeSource.CHEF,
                chef_message=message,
                chef_recipe_index=recipe_index,
                ingredients=[
                    _build_ingredient(ingredient) for ingredient in card["ingredients"]
                ],
                steps=[{"text": step} for step in card["steps"]],
            )
    except IntegrityError:
        # A parallel request saved the same card first.
        return _find_saved_chef_recipe(user, message, recipe_index), False
    return recipe, True


def _find_chef_message(user, message_id):
    messages = ChefMessage.objects.filter(
        pk=message_id,
        role=ChefMessageRole.ASSISTANT,
        conversation__user=user,
        conversation__fridge__in=Fridge.objects.visible_to(user),
    )
    message = messages.first()
    if message is None:
        raise ChefRecipeNotFoundError
    return message


def _read_chef_card(message, recipe_index):
    recipes = message.recipes if isinstance(message.recipes, list) else []
    if not 0 <= recipe_index < len(recipes):
        raise ChefRecipeNotFoundError
    card = read_recipe(recipes[recipe_index])
    if card is None:
        raise ChefRecipeNotFoundError
    return card


def _find_saved_chef_recipe(user, message, recipe_index):
    return Recipe.objects.filter(
        user=user,
        chef_message=message,
        chef_recipe_index=recipe_index,
    ).first()


def _read_cook_time(minutes):
    return minutes if minutes <= MAX_COOK_TIME_MINUTES else None


def _build_ingredient(ingredient):
    """An ingredient of the journal from an ingredient of the card.

    The unit of a card is free text. One that the journal knows («г», «шт»)
    becomes a real unit; any other («ст. л.») stays in the name, so the
    amount is not lost.
    """
    name = ingredient["name"]
    quantity = _read_quantity(ingredient["quantity"])
    unit_label = ingredient["unit"]
    if quantity is None:
        return {"name": name}
    unit = _UNIT_BY_LABEL.get((unit_label or "").strip().casefold())
    if unit is not None:
        return {"name": name, "quantity": quantity, "unit": unit}
    number = f"{quantity.normalize():f}".replace(".", ",")
    amount = f"{number} {unit_label or ''}".strip()
    return {"name": f"{name}, {amount}"[:MAX_NAME_LENGTH]}


def _read_quantity(quantity):
    if quantity is None:
        return None
    value = Decimal(str(quantity)).quantize(Decimal("0.001"))
    return value if value >= MIN_QUANTITY else None


_UNIT_BY_LABEL = {str(label).casefold(): value for value, label in ProductUnit.choices}
