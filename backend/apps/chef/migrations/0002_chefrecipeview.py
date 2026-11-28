import uuid

import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("chef", "0001_initial"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="ChefRecipeView",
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
                ("recipe_index", models.PositiveSmallIntegerField()),
                ("title", models.CharField(max_length=120)),
                (
                    "viewed_at",
                    models.DateTimeField(default=django.utils.timezone.now),
                ),
                ("is_cooked", models.BooleanField(blank=True, null=True)),
                ("answered_at", models.DateTimeField(blank=True, null=True)),
                (
                    "message",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="recipe_views",
                        to="chef.chefmessage",
                    ),
                ),
                (
                    "user",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="chef_recipe_views",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={"ordering": ["-viewed_at", "-id"]},
        ),
        migrations.AddIndex(
            model_name="chefrecipeview",
            index=models.Index(
                fields=["user", "-viewed_at"],
                name="chef_recipe_view_user_recent",
            ),
        ),
        migrations.AddConstraint(
            model_name="chefrecipeview",
            constraint=models.UniqueConstraint(
                fields=("user", "message", "recipe_index"),
                name="chef_recipe_view_unique_recipe",
            ),
        ),
    ]
