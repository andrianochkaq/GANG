import uuid
from decimal import Decimal

import django.core.validators
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("products", "0004_catalogproduct_barcode"),
    ]

    operations = [
        migrations.CreateModel(
            name="MeasurementConversion",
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
                ("name_genitive", models.CharField(max_length=60)),
                (
                    "measure",
                    models.CharField(
                        choices=[
                            ("tsp", "чайна ложка"),
                            ("tbsp", "столова ложка"),
                        ],
                        max_length=4,
                    ),
                ),
                (
                    "grams_per_measure",
                    models.DecimalField(
                        decimal_places=1,
                        max_digits=5,
                        validators=[
                            django.core.validators.MinValueValidator(Decimal("0.1"))
                        ],
                    ),
                ),
                ("source", models.CharField(max_length=120)),
                (
                    "catalog_product",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="measurement_conversions",
                        to="products.catalogproduct",
                    ),
                ),
            ],
            options={
                "ordering": ["catalog_product__name", "measure"],
            },
        ),
        migrations.AddConstraint(
            model_name="measurementconversion",
            constraint=models.UniqueConstraint(
                fields=("catalog_product", "measure"),
                name="measurement_conversion_unique_measure",
            ),
        ),
    ]
