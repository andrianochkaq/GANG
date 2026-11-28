import datetime
import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models

ACTIVITY_LEVEL_CHOICES = [
    ("sedentary", "Сидячий спосіб життя"),
    ("light", "Легка активність"),
    ("moderate", "Помірна активність"),
    ("active", "Висока активність"),
    ("very_active", "Дуже висока активність"),
]
WEIGHT_GOAL_CHOICES = [
    ("lose", "Схуднути"),
    ("maintain", "Підтримувати вагу"),
    ("gain", "Набрати вагу"),
]
GOAL_MODE_CHOICES = [
    ("manual", "Вручну"),
    ("automatic", "Автоматично"),
]


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0004_user_last_fridge"),
    ]

    operations = [
        migrations.CreateModel(
            name="UserProfile",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4,
                        editable=False,
                        primary_key=True,
                        serialize=False,
                    ),
                ),
                (
                    "weight_kg",
                    models.DecimalField(
                        blank=True, decimal_places=1, max_digits=4, null=True
                    ),
                ),
                ("height_cm", models.PositiveSmallIntegerField(blank=True, null=True)),
                ("birth_year", models.PositiveSmallIntegerField(blank=True, null=True)),
                (
                    "activity_level",
                    models.CharField(
                        blank=True,
                        choices=ACTIVITY_LEVEL_CHOICES,
                        max_length=11,
                        null=True,
                    ),
                ),
                (
                    "goal",
                    models.CharField(
                        choices=WEIGHT_GOAL_CHOICES,
                        default="maintain",
                        max_length=8,
                    ),
                ),
                ("is_water_enabled", models.BooleanField(default=False)),
                ("water_goal_ml", models.PositiveSmallIntegerField(default=2000)),
                (
                    "water_mode",
                    models.CharField(
                        choices=GOAL_MODE_CHOICES,
                        default="manual",
                        max_length=9,
                    ),
                ),
                (
                    "water_active_from",
                    models.TimeField(default=datetime.time(8, 0)),
                ),
                (
                    "water_active_until",
                    models.TimeField(default=datetime.time(22, 0)),
                ),
                ("has_water_in_header", models.BooleanField(default=False)),
                ("is_calories_enabled", models.BooleanField(default=False)),
                (
                    "calories_mode",
                    models.CharField(
                        choices=GOAL_MODE_CHOICES,
                        default="manual",
                        max_length=9,
                    ),
                ),
                ("kcal_goal", models.PositiveSmallIntegerField(blank=True, null=True)),
                (
                    "protein_goal_g",
                    models.PositiveSmallIntegerField(blank=True, null=True),
                ),
                ("fat_goal_g", models.PositiveSmallIntegerField(blank=True, null=True)),
                (
                    "carbs_goal_g",
                    models.PositiveSmallIntegerField(blank=True, null=True),
                ),
                (
                    "user",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="profile",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
        ),
    ]
