from rest_framework import serializers

from .models import Receipt


class ReceiptUploadSerializer(serializers.Serializer):
    image = serializers.FileField(
        error_messages={
            "required": "Додайте фото чека.",
            "empty": "Файл порожній.",
            "invalid": "Додайте фото чека.",
        },
    )


class ReceiptSerializer(serializers.ModelSerializer):
    class Meta:
        model = Receipt
        fields = [
            "id",
            "status",
            "result",
            "error_message",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields
