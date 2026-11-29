import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0005_userprofile"),
    ]

    operations = [
        migrations.AlterField(
            model_name="onetimecode",
            name="purpose",
            field=models.CharField(
                choices=[
                    ("email_verification", "Підтвердження email"),
                    ("phone_login", "Вхід за телефоном"),
                    ("telegram_login", "Вхід через Telegram"),
                    ("email_link", "Додавання email"),
                    ("phone_link", "Додавання телефону"),
                ],
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="telegramloginrequest",
            name="linking_user",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.CASCADE,
                related_name="+",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
    ]
