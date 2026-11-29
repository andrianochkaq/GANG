import uuid

import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models

import apps.fridges.models


class Migration(migrations.Migration):
    dependencies = [
        ("fridges", "0001_initial"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="FridgeInvite",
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
                (
                    "token",
                    models.CharField(
                        default=apps.fridges.models.generate_invite_token,
                        editable=False,
                        max_length=64,
                        unique=True,
                    ),
                ),
                ("max_uses", models.PositiveIntegerField()),
                ("use_count", models.PositiveIntegerField(default=0)),
                ("expires_at", models.DateTimeField(blank=True, null=True)),
                ("revoked_at", models.DateTimeField(blank=True, null=True)),
                (
                    "created_at",
                    models.DateTimeField(default=django.utils.timezone.now),
                ),
                (
                    "created_by",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="created_fridge_invites",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    "fridge",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="invites",
                        to="fridges.fridge",
                    ),
                ),
            ],
            options={
                "constraints": [
                    models.CheckConstraint(
                        condition=models.Q(("max_uses__gte", 1)),
                        name="fridges_invite_max_uses_positive",
                    ),
                    models.CheckConstraint(
                        condition=models.Q(("use_count__lte", models.F("max_uses"))),
                        name="fridges_invite_use_count_within_max_uses",
                    ),
                ],
            },
        ),
    ]
