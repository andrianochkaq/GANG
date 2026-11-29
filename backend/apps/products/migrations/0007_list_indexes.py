from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("products", "0006_writeoff_writeoffline"),
    ]

    operations = [
        migrations.AddIndex(
            model_name="fridgeitem",
            index=models.Index(
                fields=["fridge", "name", "id"], name="fridge_item_fridge_name"
            ),
        ),
        migrations.AddIndex(
            model_name="fridgeitem",
            index=models.Index(
                fields=["fridge", "expires_at"], name="fridge_item_fridge_expiry"
            ),
        ),
        migrations.AddIndex(
            model_name="stockmovement",
            index=models.Index(
                fields=["fridge", "-at", "-id"], name="stock_move_fridge_recent"
            ),
        ),
        migrations.AddIndex(
            model_name="stockmovement",
            index=models.Index(
                fields=["item", "-at", "-id"], name="stock_move_item_recent"
            ),
        ),
    ]
