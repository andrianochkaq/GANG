from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0006_account_linking"),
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
                    ("account_deletion", "Видалення облікового запису"),
                ],
                max_length=20,
            ),
        ),
    ]
