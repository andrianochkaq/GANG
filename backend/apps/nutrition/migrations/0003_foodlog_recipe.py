from decimal import Decimal

import django.core.validators
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("nutrition", "0002_foodlog"),
        ("recipes", "0003_recipe_photo_generation"),
    ]

    operations = [
        migrations.AddField(
            model_name="foodlog",
            name="recipe",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="+",
                to="recipes.recipe",
            ),
        ),
        migrations.AddField(
            model_name="foodlog",
            name="servings",
            field=models.DecimalField(
                blank=True,
                decimal_places=1,
                max_digits=5,
                null=True,
                validators=[
                    django.core.validators.MinValueValidator(Decimal("0.1")),
                    django.core.validators.MaxValueValidator(Decimal("100")),
                ],
            ),
        ),
        migrations.AddField(
            model_name="foodlog",
            name="is_approximate",
            field=models.BooleanField(default=False),
        ),
    ]
