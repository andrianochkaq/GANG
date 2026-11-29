import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("chef", "0002_chefrecipeview"),
        ("recipes", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="recipe",
            name="chef_message",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="saved_recipes",
                to="chef.chefmessage",
            ),
        ),
        migrations.AddField(
            model_name="recipe",
            name="chef_recipe_index",
            field=models.PositiveSmallIntegerField(blank=True, null=True),
        ),
        migrations.AddConstraint(
            model_name="recipe",
            constraint=models.UniqueConstraint(
                fields=("chef_message", "chef_recipe_index"),
                name="recipes_recipe_chef_origin_unique",
            ),
        ),
    ]
