import django.core.validators
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("products", "0003_catalogproduct_density_g_per_ml"),
    ]

    operations = [
        migrations.AddField(
            model_name="catalogproduct",
            name="barcode",
            field=models.CharField(
                blank=True,
                max_length=14,
                null=True,
                unique=True,
                validators=[
                    django.core.validators.RegexValidator(
                        "^\\d{8,14}$", "Штрихкод має містити 8–14 цифр."
                    )
                ],
            ),
        ),
    ]
