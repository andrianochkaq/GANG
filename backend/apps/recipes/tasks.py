"""Celery tasks of the recipes app."""

import logging

from celery import shared_task
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.utils import timezone

from core.ai.images import build_recipe_photo_prompt, generate_image

from .models import Recipe, RecipePhotoStatus

logger = logging.getLogger(__name__)


@shared_task
def generate_recipe_photo(recipe_id):
    """Draw a photo of the dish, keep it, and put its address on the recipe.

    The recipe works without a photo until this ends. A recipe that is no
    longer waiting for a photo (deleted, photo added by hand, a second run)
    is left alone, so one recipe never gets two generated photos.
    """
    recipe = Recipe.objects.filter(pk=recipe_id).prefetch_related("ingredients").first()
    if recipe is None or recipe.photo_status != RecipePhotoStatus.PENDING:
        return
    if recipe.photo_url:
        return
    try:
        prompt = build_recipe_photo_prompt(
            recipe.title, [ingredient.name for ingredient in recipe.ingredients.all()]
        )
        image = generate_image(
            feature="recipe_photo", prompt=prompt, user_id=recipe.user_id
        )
        file_name = default_storage.save(
            f"recipes/{recipe.pk}{image.extension}", ContentFile(image.data)
        )
    except Exception:
        logger.exception("The photo of recipe %s could not be made.", recipe_id)
        _finish_waiting(recipe, status=RecipePhotoStatus.FAILED)
        return
    is_saved = _finish_waiting(
        recipe,
        status=RecipePhotoStatus.READY,
        photo_url=default_storage.url(file_name),
        photo_is_ai_generated=True,
    )
    if not is_saved:
        # The recipe got a photo of its own while this one was being made.
        default_storage.delete(file_name)


def _finish_waiting(recipe, *, status, **changes):
    """Set the status (and ``changes``) only if the recipe still waits."""
    changed = Recipe.objects.filter(
        pk=recipe.pk,
        photo_status=RecipePhotoStatus.PENDING,
        photo_url="",
    ).update(photo_status=status, updated_at=timezone.now(), **changes)
    return changed == 1
