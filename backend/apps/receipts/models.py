"""Receipts models: a photo of a shopping receipt and what was read from it.

A person uploads a photo to a fridge. A background job then reads it, and
the receipt moves through ``uploaded`` → ``processing`` → ``ready`` or
``failed``. The parsed lines are kept in ``result`` until the person
confirms them (FC-404).
"""

import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone


class ReceiptStatus(models.TextChoices):
    """Where a receipt is on its way from upload to parsed lines."""

    UPLOADED = "uploaded", "Завантажено"
    PROCESSING = "processing", "Обробляється"
    READY = "ready", "Готово"
    FAILED = "failed", "Не вдалося"


class ReceiptImageType(models.TextChoices):
    """The image formats a receipt photo may have."""

    JPEG = "image/jpeg", "JPEG"
    PNG = "image/png", "PNG"
    HEIC = "image/heic", "HEIC"


def build_receipt_image_path(instance, filename):
    """Store the photo under a random name, never the one the person sent."""
    extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else "bin"
    return f"receipts/{instance.fridge_id}/{uuid.uuid4().hex}.{extension}"


class Receipt(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    fridge = models.ForeignKey(
        "fridges.Fridge",
        on_delete=models.CASCADE,
        related_name="receipts",
    )
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    image = models.FileField(upload_to=build_receipt_image_path)
    content_type = models.CharField(max_length=10, choices=ReceiptImageType.choices)
    size_bytes = models.PositiveIntegerField()
    status = models.CharField(
        max_length=10,
        choices=ReceiptStatus.choices,
        default=ReceiptStatus.UPLOADED,
    )
    # What was read from the photo; empty until the status is ``ready``.
    result = models.JSONField(null=True, blank=True)
    # Why it failed, in Ukrainian, for the person to read.
    error_message = models.CharField(max_length=200, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"Receipt {self.pk} ({self.status})"
