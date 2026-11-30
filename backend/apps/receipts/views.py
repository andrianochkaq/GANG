"""The receipts API: upload a photo and poll its status.

Everything lives under ``/api/fridges/<fridge_id>/receipts/`` and is open
to the active members of that fridge only; anybody else gets 404
(``IsFridgeMember``).
"""

from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.viewsets import GenericViewSet

from apps.accounts.serializers import ApiErrorSerializer
from apps.accounts.views.responses import (
    build_error_response,
    build_validation_error_response,
)
from apps.fridges.models import Fridge
from apps.fridges.permissions import IsFridgeMember

from .models import Receipt
from .serializers import ReceiptSerializer, ReceiptUploadSerializer
from .services.upload import (
    MAX_RECEIPT_BYTES,
    ReceiptTooLargeError,
    UnsupportedReceiptTypeError,
    create_receipt,
)
from .tasks import RECEIPT_QUEUE, parse_receipt
from .throttles import ReceiptUploadThrottle


class ReceiptViewSet(
    mixins.RetrieveModelMixin,
    GenericViewSet,
):
    permission_classes = [IsFridgeMember]
    serializer_class = ReceiptSerializer
    parser_classes = [MultiPartParser, FormParser]
    lookup_url_kwarg = "receipt_id"
    lookup_value_regex = "[0-9a-fA-F-]{36}"
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        return Receipt.objects.filter(fridge_id=self.kwargs["fridge_id"])

    def get_throttles(self):
        # Only an upload costs money; polling a status is free.
        if self.action == "create":
            return [ReceiptUploadThrottle()]
        return super().get_throttles()

    @extend_schema(
        request={"multipart/form-data": ReceiptUploadSerializer},
        responses={
            201: ReceiptSerializer,
            400: ApiErrorSerializer,
            413: ApiErrorSerializer,
            415: ApiErrorSerializer,
            429: ApiErrorSerializer,
        },
        summary="Upload a receipt photo (JPEG, PNG or HEIC, up to 10 MB)",
    )
    def create(self, request, fridge_id):
        serializer = ReceiptUploadSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        fridge = Fridge.objects.get(pk=fridge_id)
        try:
            receipt = create_receipt(
                fridge,
                request.user,
                serializer.validated_data["image"],
            )
        except ReceiptTooLargeError:
            return build_error_response(
                "receipt_too_large",
                f"Фото завелике. Найбільший розмір — {MAX_RECEIPT_BYTES // 2**20} МБ.",
                status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            )
        except UnsupportedReceiptTypeError:
            return build_error_response(
                "receipt_unsupported_type",
                "Підтримуємо лише фото у форматах JPEG, PNG або HEIC.",
                status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            )
        # Start the job only after the receipt is saved for good.
        transaction.on_commit(
            lambda: parse_receipt.apply_async(
                args=[str(receipt.pk)],
                queue=RECEIPT_QUEUE,
            )
        )
        return Response(
            ReceiptSerializer(receipt).data,
            status=status.HTTP_201_CREATED,
        )

    @extend_schema(
        responses={200: ReceiptSerializer},
        summary="Poll a receipt until its status is ready or failed",
    )
    def retrieve(self, request, fridge_id, receipt_id):
        return super().retrieve(request, fridge_id=fridge_id, receipt_id=receipt_id)
