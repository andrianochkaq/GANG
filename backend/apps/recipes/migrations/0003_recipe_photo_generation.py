import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ("recipes", "0002_recipe_chef_origin"),
    ]

    operations = [
        migrations.AddField(
            model_name="recipe",
            name="photo_is_ai_generated",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="recipe",
            name="photo_status",
            field=models.CharField(
                blank=True,
                choices=[
                    ("pending", "Фото створюється"),
                    ("ready", "Фото готове"),
                    ("failed", "Не вдалося створити фото"),
                    ("limit_reached", "Денний ліміт фото вичерпано"),
                ],
                max_length=13,
            ),
        ),
        migrations.CreateModel(
            name="RecipePhotoRequest",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                (
                    "recipe",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="photo_requests",
                        to="recipes.recipe",
                    ),
                ),
                (
                    "user",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="recipe_photo_requests",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={
                "indexes": [
                    models.Index(
                        fields=["user", "created_at"],
                        name="recipes_photo_req_user_idx",
                    )
                ],
            },
        ),
    ]
