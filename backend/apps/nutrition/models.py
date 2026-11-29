"""Nutrition models: the water the user has drunk and the food they ate.

One ``WaterLog`` row is one drink. The total of a day (a calendar day in
``settings.TIME_ZONE``) is compared with the water goal of the user's
profile; the rules live in ``water.py`` and ``reminders.py``.

One ``FoodLog`` row is one food entry of a day and a meal, in grams. It
keeps the nutrition per 100 g it was worked out from and the result, so a
later change of the catalog never rewrites the history. The rules live in
``food.py``.
"""

import uuid
from decimal import Decimal

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone

from apps.products.models import MAX_KCAL_PER_100G, MAX_NUTRIENT_GRAMS_PER_100G

MAX_WATER_ENTRY_ML = 2000
MIN_FOOD_AMOUNT_G = Decimal("0.1")
MAX_FOOD_AMOUNT_G = Decimal("10000")
MIN_RECIPE_SERVINGS = Decimal("0.1")
MAX_RECIPE_SERVINGS = Decimal("100")


class WaterLog(models.Model):
    """One drink of water, in millilitres."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="water_logs",
    )
    amount_ml = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(MAX_WATER_ENTRY_ML)],
    )
    logged_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["logged_at", "id"]
        indexes = [
            models.Index(
                fields=["user", "logged_at"],
                name="nutrition_water_user_time",
            ),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount_ml__gt=0),
                name="nutrition_waterlog_amount_positive",
            ),
        ]

    def __str__(self):
        return f"{self.amount_ml} мл"


class FoodMeal(models.TextChoices):
    """The meals of a day, in the order they are shown."""

    BREAKFAST = "breakfast", "Сніданок"
    LUNCH = "lunch", "Обід"
    DINNER = "dinner", "Вечеря"
    SNACK = "snack", "Перекус"


def _build_per_100g_field(maximum):
    """Return a field for an amount per 100 g with one decimal place."""
    return models.DecimalField(
        max_digits=4,
        decimal_places=1,
        validators=[MinValueValidator(0), MaxValueValidator(maximum)],
    )


def _build_amount_field():
    """Return a field for a worked-out amount with one decimal place."""
    return models.DecimalField(max_digits=8, decimal_places=1)


class FoodLog(models.Model):
    """One food the user ate: a day, a meal, an amount in grams.

    The food is a catalog product or a custom name. For a catalog product,
    ``name`` and the values per 100 g are copied from it when the entry is
    made. A recipe entry points to a ``recipe`` and a number of
    ``servings``; its ``amount_g`` is the weight of the catalog ingredients
    in those servings, and ``is_approximate`` is true when some ingredients
    could not be counted. ``kcal``, ``protein_g``, ``fat_g`` and ``carbs_g``
    are the amounts for ``amount_g``, rounded to 0.1, so the day's totals
    are exact sums.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="food_logs",
    )
    day = models.DateField()
    meal = models.CharField(max_length=9, choices=FoodMeal.choices)
    catalog_product = models.ForeignKey(
        "products.CatalogProduct",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    recipe = models.ForeignKey(
        "recipes.Recipe",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    servings = models.DecimalField(
        max_digits=5,
        decimal_places=1,
        null=True,
        blank=True,
        validators=[
            MinValueValidator(MIN_RECIPE_SERVINGS),
            MaxValueValidator(MAX_RECIPE_SERVINGS),
        ],
    )
    is_approximate = models.BooleanField(default=False)
    name = models.CharField(max_length=120)
    amount_g = models.DecimalField(
        max_digits=6,
        decimal_places=1,
        validators=[
            MinValueValidator(MIN_FOOD_AMOUNT_G),
            MaxValueValidator(MAX_FOOD_AMOUNT_G),
        ],
    )
    kcal_per_100g = _build_per_100g_field(MAX_KCAL_PER_100G)
    protein_per_100g = _build_per_100g_field(MAX_NUTRIENT_GRAMS_PER_100G)
    fat_per_100g = _build_per_100g_field(MAX_NUTRIENT_GRAMS_PER_100G)
    carbs_per_100g = _build_per_100g_field(MAX_NUTRIENT_GRAMS_PER_100G)
    kcal = _build_amount_field()
    protein_g = _build_amount_field()
    fat_g = _build_amount_field()
    carbs_g = _build_amount_field()
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["day", "created_at", "id"]
        indexes = [
            models.Index(
                fields=["user", "day"],
                name="nutrition_food_user_day",
            ),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount_g__gt=0),
                name="nutrition_foodlog_amount_positive",
            ),
        ]

    def __str__(self):
        return f"{self.name}, {self.amount_g} г"
