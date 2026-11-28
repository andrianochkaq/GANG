"""Recipes the user opened, and the question «Ви це приготували?».

Opening a recipe from a Chef answer is recorded once per recipe. For 24
hours after that, the recipe is «pending» until the user answers the
question (yes or no). An answer is final.
"""

from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.chef.models import ChefMessage, ChefMessageRole, ChefRecipeView
from apps.fridges.models import Fridge

PENDING_WINDOW = timedelta(hours=24)
TITLE_MAX_LENGTH = 120


class RecipeNotFoundError(Exception):
    """The message is not the user's, or has no recipe with that number."""


class RecipeAlreadyAnsweredError(Exception):
    """The question about this recipe was answered before."""


def record_recipe_view(user, message_id, recipe_index):
    """Remember that the user opened a recipe; return the record.

    Opening the same recipe again moves its time up while it is still
    unanswered, and changes nothing once it is answered.
    """
    message = _find_message(user, message_id)
    recipes = message.recipes if isinstance(message.recipes, list) else []
    if not 0 <= recipe_index < len(recipes):
        raise RecipeNotFoundError
    title = _read_title(recipes[recipe_index])
    with transaction.atomic():
        recipe_view, is_new = ChefRecipeView.objects.get_or_create(
            user=user,
            message=message,
            recipe_index=recipe_index,
            defaults={"title": title},
        )
        if not is_new and recipe_view.answered_at is None:
            recipe_view.viewed_at = timezone.now()
            recipe_view.save(update_fields=["viewed_at"])
        return recipe_view


def list_pending_recipe_views(user):
    """Recipes opened in the last 24 hours with no answer yet, newest first."""
    visible_fridges = Fridge.objects.visible_to(user)
    window_start = timezone.now() - PENDING_WINDOW
    recipe_views = ChefRecipeView.objects.filter(
        user=user,
        answered_at__isnull=True,
        viewed_at__gte=window_start,
        message__conversation__fridge__in=visible_fridges,
    )
    return recipe_views.select_related("message__conversation")


def answer_recipe_view(recipe_view, is_cooked):
    """Save the answer; the recipe leaves the pending list."""
    with transaction.atomic():
        locked_view = ChefRecipeView.objects.select_for_update().get(pk=recipe_view.pk)
        if locked_view.answered_at is not None:
            raise RecipeAlreadyAnsweredError
        locked_view.is_cooked = is_cooked
        locked_view.answered_at = timezone.now()
        locked_view.save(update_fields=["is_cooked", "answered_at"])
        return locked_view


def _find_message(user, message_id):
    visible_fridges = Fridge.objects.visible_to(user)
    messages = ChefMessage.objects.filter(
        pk=message_id,
        role=ChefMessageRole.ASSISTANT,
        conversation__user=user,
        conversation__fridge__in=visible_fridges,
    )
    message = messages.select_related("conversation").first()
    if message is None:
        raise RecipeNotFoundError
    return message


def _read_title(recipe):
    title = recipe.get("title") if isinstance(recipe, dict) else None
    if not isinstance(title, str) or not title.strip():
        return "Рецепт"
    return title.strip()[:TITLE_MAX_LENGTH]
