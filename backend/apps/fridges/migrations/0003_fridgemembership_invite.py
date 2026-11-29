import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("fridges", "0002_fridgeinvite"),
    ]

    operations = [
        migrations.AddField(
            model_name="fridgemembership",
            name="invite",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="requests",
                to="fridges.fridgeinvite",
            ),
        ),
    ]
