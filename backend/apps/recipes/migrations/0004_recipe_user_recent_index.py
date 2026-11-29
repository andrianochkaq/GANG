from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("recipes", "0003_recipe_photo_generation"),
    ]

    operations = [
        migrations.AddIndex(
            model_name="recipe",
            index=models.Index(
                fields=["user", "-created_at", "-id"],
                name="recipes_recipe_user_recent",
            ),
        ),
    ]
