import uuid

import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models

UNIT_CHOICES = [
    ("g", "г"),
    ("kg", "кг"),
    ("ml", "мл"),
    ("l", "л"),
    ("pcs", "шт"),
    ("pack", "уп"),
]
REASON_CHOICES = [
    ("manual", "Вручну"),
    ("calories", "Підрахунок калорій"),
    ("recipe", "Рецепт"),
    ("receipt", "Чек"),
    ("shopping", "Список покупок"),
]


class Migration(migrations.Migration):
    dependencies = [
        ("fridges", "0001_initial"),
        ("products", "0005_measurementconversion"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="WriteOff",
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
                ("reason", models.CharField(choices=REASON_CHOICES, max_length=8)),
                (
                    "created_at",
                    models.DateTimeField(default=django.utils.timezone.now),
                ),
                ("undone_at", models.DateTimeField(blank=True, null=True)),
                (
                    "fridge",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="write_offs",
                        to="fridges.fridge",
                    ),
                ),
                (
                    "user",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="+",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={"ordering": ["-created_at", "-id"]},
        ),
        migrations.CreateModel(
            name="WriteOffLine",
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
                ("position", models.PositiveSmallIntegerField()),
                ("source_item_id", models.UUIDField()),
                ("name", models.CharField(max_length=120)),
                ("unit", models.CharField(choices=UNIT_CHOICES, max_length=4)),
                (
                    "quantity_removed",
                    models.DecimalField(decimal_places=3, max_digits=12),
                ),
                ("is_item_removed", models.BooleanField(default=False)),
                ("expires_at", models.DateField(blank=True, null=True)),
                ("opened_at", models.DateField(blank=True, null=True)),
                ("item_created_at", models.DateTimeField()),
                (
                    "added_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="+",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    "catalog_product",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="+",
                        to="products.catalogproduct",
                    ),
                ),
                (
                    "category",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="+",
                        to="products.category",
                    ),
                ),
                (
                    "write_off",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="lines",
                        to="products.writeoff",
                    ),
                ),
            ],
            options={"ordering": ["position"]},
        ),
        migrations.AddConstraint(
            model_name="writeoffline",
            constraint=models.UniqueConstraint(
                fields=("write_off", "position"),
                name="products_writeoffline_unique_position",
            ),
        ),
    ]
