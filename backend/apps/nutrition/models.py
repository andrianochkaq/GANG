"""Nutrition models: the water the user has drunk.

One ``WaterLog`` row is one drink. The total of a day (a calendar day in
``settings.TIME_ZONE``) is compared with the water goal of the user's
profile; the rules live in ``water.py`` and ``reminders.py``.
"""

import uuid

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone

MAX_WATER_ENTRY_ML = 2000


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
