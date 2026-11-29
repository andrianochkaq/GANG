"""Recipes of a person: what they cook, kept by the person, not by a fridge."""

import uuid
from decimal import Decimal

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from apps.products.models import CatalogProduct, ProductUnit

MAX_SERVINGS = 100
MAX_COOK_TIME_MINUTES = 1440


class RecipeSource(models.TextChoices):
    """Who wrote the recipe: the person, or the AI Chef.

    A chef recipe saved from a chat remembers where it came from
    (``Recipe.chef_message`` and ``chef_recipe_index``), so saving the
    same card twice finds the first copy.
    """

    OWN = "own", "Власний"
    CHEF = "chef", "AI-кухар"


class RecipePhotoStatus(models.TextChoices):
    """Where the photo of a recipe stands; empty means nobody asked for one.

    ``ready`` says nothing about who made the picture: see
    ``Recipe.photo_is_ai_generated``.
    """

    PENDING = "pending", "Фото створюється"
    READY = "ready", "Фото готове"
    FAILED = "failed", "Не вдалося створити фото"
    LIMIT_REACHED = "limit_reached", "Денний ліміт фото вичерпано"


# What the app shows next to a recipe for a status that needs words.
RECIPE_PHOTO_MESSAGES = {
    RecipePhotoStatus.FAILED: "Не вдалося створити фото. Спробуйте ще раз.",
    RecipePhotoStatus.LIMIT_REACHED: "Денний ліміт фото вичерпано, спробуйте завтра.",
}


class Recipe(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="recipes",
    )
    title = models.CharField(max_length=120)
    description = models.TextField(blank=True)
    servings = models.PositiveSmallIntegerField(
        default=1,
        validators=[MinValueValidator(1), MaxValueValidator(MAX_SERVINGS)],
    )
    cook_time_minutes = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1), MaxValueValidator(MAX_COOK_TIME_MINUTES)],
    )
    photo_url = models.URLField(max_length=500, blank=True)
    photo_is_ai_generated = models.BooleanField(default=False)
    photo_status = models.CharField(
        max_length=13,
        choices=RecipePhotoStatus.choices,
        blank=True,
    )
    source = models.CharField(
        max_length=4,
        choices=RecipeSource.choices,
        default=RecipeSource.OWN,
    )
    chef_message = models.ForeignKey(
        "chef.ChefMessage",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="saved_recipes",
    )
    chef_recipe_index = models.PositiveSmallIntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [
            # The list of my recipes, the newest first.
            models.Index(
                fields=["user", "-created_at", "-id"],
                name="recipes_recipe_user_recent",
            ),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["chef_message", "chef_recipe_index"],
                name="recipes_recipe_chef_origin_unique",
            ),
        ]

    def __str__(self):
        return self.title


class RecipePhotoRequest(models.Model):
    """One ask for a generated photo; the rows of a day make the daily limit.

    A row stays when its recipe is deleted (``recipe`` becomes empty), so
    deleting and saving again cannot be used to get around the limit.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="recipe_photo_requests",
    )
    recipe = models.ForeignKey(
        Recipe,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="photo_requests",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(
                fields=["user", "created_at"], name="recipes_photo_req_user_idx"
            ),
        ]


class RecipeIngredient(models.Model):
    """One ingredient; ``position`` is its place in the list, from 1.

    The amount is optional («сіль за смаком»). When it is given, the unit
    is given too.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    recipe = models.ForeignKey(
        Recipe,
        on_delete=models.CASCADE,
        related_name="ingredients",
    )
    name = models.CharField(max_length=120)
    catalog_product = models.ForeignKey(
        CatalogProduct,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="recipe_ingredients",
    )
    quantity = models.DecimalField(
        max_digits=10,
        decimal_places=3,
        null=True,
        blank=True,
        validators=[MinValueValidator(Decimal("0.001"))],
    )
    unit = models.CharField(max_length=4, choices=ProductUnit.choices, blank=True)
    position = models.PositiveSmallIntegerField()

    class Meta:
        ordering = ["position"]
        constraints = [
            models.UniqueConstraint(
                fields=["recipe", "position"],
                name="recipes_ingredient_position_unique",
            ),
        ]

    def __str__(self):
        return self.name


class RecipeStep(models.Model):
    """One step of the method; ``position`` is its place, from 1."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    recipe = models.ForeignKey(
        Recipe,
        on_delete=models.CASCADE,
        related_name="steps",
    )
    text = models.TextField()
    position = models.PositiveSmallIntegerField()

    class Meta:
        ordering = ["position"]
        constraints = [
            models.UniqueConstraint(
                fields=["recipe", "position"],
                name="recipes_step_position_unique",
            ),
        ]

    def __str__(self):
        return self.text[:40]
