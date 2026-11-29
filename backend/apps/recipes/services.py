"""Writing a recipe together with its ingredients and steps."""

from django.db import transaction

from .models import Recipe, RecipeIngredient, RecipeStep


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
