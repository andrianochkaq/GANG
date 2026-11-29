"""The products API: fridge items, and the barcode lookup.

Fridge items: list, add, change, remove, consume, suggest, use first.
Write-off: several items out in one request, and its undo (10 seconds).
Activity: the last 50 changes of quantities in the fridge.
They live under ``/api/fridges/<fridge_id>/items/`` and are open to
the active members of that fridge only; anybody else gets 404
(``IsFridgeMember``). The rules are in ``services/stock.py``; suggestions
are found by ``services/suggestions.py``. The barcode lookup
(``/api/products/barcodes/<code>/``) is open to any signed-in person and
is done by ``services/barcode.py``.
"""

from dataclasses import asdict

from django.db.models import Prefetch
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework.viewsets import GenericViewSet

from apps.accounts.serializers import ApiErrorSerializer
from apps.accounts.views.responses import (
    build_error_response,
    build_validation_error_response,
)
from apps.fridges.models import Fridge
from apps.fridges.permissions import IsFridgeMember

from .models import FridgeItem, ProductUnit, StockMovement, WriteOff
from .pagination import FridgeItemCursorPagination
from .serializers import (
    BarcodeProductSerializer,
    FridgeActivityListSerializer,
    FridgeActivitySerializer,
    FridgeItemBulkResponseSerializer,
    FridgeItemBulkSerializer,
    FridgeItemConsumeResponseSerializer,
    FridgeItemConsumeSerializer,
    FridgeItemCreateSerializer,
    FridgeItemSerializer,
    FridgeItemUpdateSerializer,
    ProductSuggestionListSerializer,
    ProductSuggestionQuerySerializer,
    ProductSuggestionSerializer,
    UseFirstListSerializer,
    WriteOffCreateSerializer,
    WriteOffSerializer,
    WriteOffUndoResponseSerializer,
)
from .services.barcode import InvalidBarcodeError, look_up_barcode
from .services.stock import (
    CategoryRequiredError,
    ItemNotFoundError,
    QuantityBelowZeroError,
    WriteOffAlreadyUndoneError,
    WriteOffExpiredError,
    WriteOffLineError,
    add_item,
    add_items,
    consume_item,
    delete_item,
    filter_items,
    undo_write_off,
    update_item,
    write_off,
)
from .services.suggestions import suggest_products
from .services.units import UnitConversionError
from .services.use_first import list_use_first_items

ACTIVITY_LIMIT = 50


class FridgeItemViewSet(GenericViewSet):
    permission_classes = [IsFridgeMember]
    serializer_class = FridgeItemSerializer
    pagination_class = FridgeItemCursorPagination
    lookup_url_kwarg = "item_id"
    lookup_value_regex = "[0-9a-fA-F-]{36}"
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        # The latest movement of every item comes in one extra query.
        latest_movement = Prefetch(
            "movements",
            queryset=StockMovement.objects.select_related("user")[:1],
            to_attr="recent_movements",
        )
        items = FridgeItem.objects.select_related("category", "fridge", "added_by")
        return items.filter(fridge_id=self.kwargs["fridge_id"]).prefetch_related(
            latest_movement
        )

    @extend_schema(
        parameters=[
            OpenApiParameter("category", str, description="Category slug"),
            OpenApiParameter("search", str, description="Part of the name"),
        ],
        responses={200: FridgeItemSerializer(many=True)},
        summary="List the items of a fridge",
    )
    def list(self, request, fridge_id):
        items = filter_items(
            self.get_queryset(),
            category_slug=request.query_params.get("category"),
            search=request.query_params.get("search"),
        )
        page = self.paginate_queryset(items)
        serializer = FridgeItemSerializer(page, many=True)
        return self.get_paginated_response(serializer.data)

    @extend_schema(
        responses={200: FridgeItemSerializer, 404: ApiErrorSerializer},
        summary="Show one item",
    )
    def retrieve(self, request, fridge_id, item_id):
        return Response(FridgeItemSerializer(self.get_object()).data)

    @extend_schema(
        request=FridgeItemCreateSerializer,
        responses={
            200: FridgeItemSerializer,
            201: FridgeItemSerializer,
            400: ApiErrorSerializer,
        },
        summary="Add a product; 200 when it raised an item that was there",
    )
    def create(self, request, fridge_id):
        serializer = FridgeItemCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        line = dict(serializer.validated_data)
        reason = line.pop("reason")
        try:
            added = add_item(
                _get_fridge(fridge_id),
                request.user,
                reason=reason,
                **line,
            )
        except CategoryRequiredError:
            return _build_category_required_response()
        http_status = status.HTTP_201_CREATED if added.is_new else status.HTTP_200_OK
        return Response(FridgeItemSerializer(added.item).data, status=http_status)

    @extend_schema(
        request=FridgeItemBulkSerializer,
        responses={
            201: FridgeItemBulkResponseSerializer,
            400: ApiErrorSerializer,
        },
        summary="Add several products at once: all of them or none",
    )
    @action(detail=False, methods=["post"], url_path="bulk")
    def bulk(self, request, fridge_id):
        serializer = FridgeItemBulkSerializer(data=request.data)
        if not serializer.is_valid():
            return _build_bulk_validation_error_response(serializer)
        lines = [dict(line) for line in serializer.validated_data["items"]]
        try:
            added = add_items(
                _get_fridge(fridge_id),
                request.user,
                lines,
                reason=serializer.validated_data["reason"],
            )
        except CategoryRequiredError:
            return _build_category_required_response()
        items = FridgeItemSerializer([entry.item for entry in added], many=True)
        return Response({"items": items.data}, status=status.HTTP_201_CREATED)

    @extend_schema(
        parameters=[
            OpenApiParameter("q", str, description="Text typed so far, up to 120"),
        ],
        responses={200: ProductSuggestionListSerializer, 400: ApiErrorSerializer},
        summary="Suggest up to 8 products while the person types",
    )
    @action(detail=False, methods=["get"], url_path="suggestions")
    def suggestions(self, request, fridge_id):
        serializer = ProductSuggestionQuerySerializer(data=request.query_params)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        found = suggest_products(fridge_id, serializer.validated_data["q"])
        data = ProductSuggestionSerializer(found, many=True).data
        return Response({"suggestions": data})

    @extend_schema(
        responses={200: UseFirstListSerializer, 404: ApiErrorSerializer},
        summary="Items to use first: expired, expiring soon, opened, oldest",
    )
    @action(detail=False, methods=["get"], url_path="use-first")
    def use_first(self, request, fridge_id):
        found = list_use_first_items(self.get_queryset())
        return Response({"items": FridgeItemSerializer(found, many=True).data})

    @extend_schema(
        request=FridgeItemUpdateSerializer,
        responses={
            200: FridgeItemSerializer,
            400: ApiErrorSerializer,
            404: ApiErrorSerializer,
        },
        summary="Change an item; a new quantity is recorded in the history",
    )
    def partial_update(self, request, fridge_id, item_id):
        item = self.get_object()
        serializer = FridgeItemUpdateSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        changes = dict(serializer.validated_data)
        reason = changes.pop("reason")
        try:
            updated_item = update_item(item, request.user, reason=reason, **changes)
        except ItemNotFoundError:
            return _build_item_not_found_response()
        return Response(FridgeItemSerializer(updated_item).data)

    @extend_schema(
        responses={204: None, 404: ApiErrorSerializer},
        summary="Remove an item; what was left is recorded in the history",
    )
    def destroy(self, request, fridge_id, item_id):
        item = self.get_object()
        try:
            delete_item(item, request.user)
        except ItemNotFoundError:
            return _build_item_not_found_response()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @extend_schema(
        request=FridgeItemConsumeSerializer,
        responses={
            200: FridgeItemConsumeResponseSerializer,
            400: ApiErrorSerializer,
            404: ApiErrorSerializer,
        },
        summary="Take an amount out; an item used up is removed",
    )
    @action(detail=True, methods=["post"], url_path="consume")
    def consume(self, request, fridge_id, item_id):
        item = self.get_object()
        serializer = FridgeItemConsumeSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        try:
            remaining_item = consume_item(
                item,
                request.user,
                serializer.validated_data["amount"],
                reason=serializer.validated_data["reason"],
                unit=serializer.validated_data.get("unit"),
            )
        except QuantityBelowZeroError as error:
            return _build_quantity_negative_response(item, error.available)
        except UnitConversionError as error:
            return _build_unit_conversion_response(error)
        except ItemNotFoundError:
            return _build_item_not_found_response()
        item_data = None
        if remaining_item is not None:
            item_data = FridgeItemSerializer(remaining_item).data
        return Response({"removed": remaining_item is None, "item": item_data})


class WriteOffView(APIView):
    """``POST /api/fridges/<fridge_id>/write-off/``: take several items out."""

    permission_classes = [IsFridgeMember]

    @extend_schema(
        request=WriteOffCreateSerializer,
        responses={
            201: WriteOffSerializer,
            400: ApiErrorSerializer,
            404: ApiErrorSerializer,
        },
        summary="Take several items out at once: all of them or none; undo for 10 s",
    )
    def post(self, request, fridge_id):
        serializer = WriteOffCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return _build_bulk_validation_error_response(serializer)
        lines = [dict(line) for line in serializer.validated_data["items"]]
        try:
            record = write_off(
                _get_fridge(fridge_id),
                request.user,
                lines,
                serializer.validated_data["reason"],
            )
        except WriteOffLineError as error:
            return _build_write_off_line_error_response(error)
        return Response(WriteOffSerializer(record).data, status=status.HTTP_201_CREATED)


class WriteOffUndoView(APIView):
    """``POST /api/fridges/<fridge_id>/write-off/<id>/undo/``: put it back."""

    permission_classes = [IsFridgeMember]

    @extend_schema(
        request=None,
        responses={
            200: WriteOffUndoResponseSerializer,
            400: ApiErrorSerializer,
            404: ApiErrorSerializer,
        },
        summary="Undo a write-off within 10 seconds; only the person who made it",
    )
    def post(self, request, fridge_id, write_off_id):
        record = (
            WriteOff.objects.select_related("fridge")
            .filter(pk=write_off_id, fridge_id=fridge_id, user=request.user)
            .first()
        )
        if record is None:
            return build_error_response(
                "write_off_not_found",
                "Списання не знайдено.",
                status.HTTP_404_NOT_FOUND,
            )
        try:
            items = undo_write_off(record, request.user)
        except WriteOffAlreadyUndoneError:
            return build_error_response(
                "write_off_already_undone",
                "Це списання вже скасовано.",
                status.HTTP_400_BAD_REQUEST,
            )
        except WriteOffExpiredError:
            return build_error_response(
                "write_off_undo_expired",
                "Скасувати списання можна лише протягом 10 секунд.",
                status.HTTP_400_BAD_REQUEST,
            )
        return Response({"items": FridgeItemSerializer(items, many=True).data})


class FridgeActivityView(APIView):
    """``GET /api/fridges/<fridge_id>/activity/``: the latest changes."""

    permission_classes = [IsFridgeMember]

    @extend_schema(
        responses={200: FridgeActivityListSerializer, 404: ApiErrorSerializer},
        summary="The last 50 changes of quantities in the fridge, newest first",
    )
    def get(self, request, fridge_id):
        movements = StockMovement.objects.filter(fridge_id=fridge_id)
        latest = movements.select_related("user")[:ACTIVITY_LIMIT]
        return Response({"activity": FridgeActivitySerializer(latest, many=True).data})


class BarcodeLookupView(APIView):
    """``GET /api/products/barcodes/<code>/``: find a product by its EAN."""

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "barcode_lookup"

    @extend_schema(
        responses={
            200: BarcodeProductSerializer,
            400: ApiErrorSerializer,
            404: ApiErrorSerializer,
        },
        summary="Find a product by EAN-8 or EAN-13: catalog, then Open Food Facts",
    )
    def get(self, request, barcode):
        try:
            found = look_up_barcode(barcode)
        except InvalidBarcodeError:
            return build_error_response(
                "invalid_barcode",
                "Штрихкод має містити 8 або 13 цифр і бути правильним.",
                status.HTTP_400_BAD_REQUEST,
            )
        if found is None:
            return build_error_response(
                "barcode_not_found",
                "Продукт зі штрихкодом не знайдено. Додайте його вручну.",
                status.HTTP_404_NOT_FOUND,
            )
        return Response(BarcodeProductSerializer(asdict(found)).data)


def _get_fridge(fridge_id):
    # IsFridgeMember has already checked that the fridge exists.
    return Fridge.objects.get(pk=fridge_id)


def flatten_error_details(errors, path="", fields=None):
    """Turn nested serializer errors into ``{"items.1.quantity": [...]}``.

    The errors of a list of lines come as a list with one entry per line or
    as a dict keyed by the line number, depending on the DRF version; both
    give the same names. Errors of the list itself stay under its name.
    """
    fields = {} if fields is None else fields
    if isinstance(errors, dict):
        for key, value in errors.items():
            flatten_error_details(value, _join_error_path(path, key), fields)
    elif isinstance(errors, list):
        for position, entry in enumerate(errors):
            if isinstance(entry, str):
                fields.setdefault(path, []).append(str(entry))
            else:
                entry_path = _join_error_path(path, position)
                flatten_error_details(entry, entry_path, fields)
    else:
        fields.setdefault(path, []).append(str(errors))
    return fields


def _join_error_path(path, key):
    if key == "non_field_errors":
        return path
    return f"{path}.{key}" if path else str(key)


def _build_bulk_validation_error_response(serializer):
    """Name the line and the field of every error: ``items.2.quantity``."""
    response = build_error_response(
        "validation_error",
        "Перевірте введені дані.",
        status.HTTP_400_BAD_REQUEST,
    )
    response.data["fields"] = flatten_error_details(serializer.errors)
    return response


def _build_write_off_line_error_response(error):
    """Name the line that failed, like ``items.2``, and say why."""
    cause = error.cause
    if isinstance(cause, QuantityBelowZeroError):
        response = _build_quantity_negative_response(error.item, cause.available)
    elif isinstance(cause, UnitConversionError):
        response = _build_unit_conversion_response(cause)
    else:
        response = build_error_response(
            "item_not_found",
            "Цього продукту вже немає в холодильнику.",
            status.HTTP_400_BAD_REQUEST,
        )
    response.data["fields"] = {f"items.{error.position}": [response.data["detail"]]}
    return response


def _build_category_required_response():
    return build_error_response(
        "category_required",
        "Вкажіть категорію продукту.",
        status.HTTP_400_BAD_REQUEST,
    )


def _build_item_not_found_response():
    return build_error_response(
        "item_not_found",
        "Цього продукту вже немає в холодильнику.",
        status.HTTP_404_NOT_FOUND,
    )


def _build_unit_conversion_response(error):
    from_label = ProductUnit(error.from_unit).label
    to_label = ProductUnit(error.to_unit).label
    return build_error_response(
        "unit_not_convertible",
        f"Не вдається перевести {from_label} у {to_label} для цього продукту.",
        status.HTTP_400_BAD_REQUEST,
    )


def _build_quantity_negative_response(item, available):
    unit_label = ProductUnit(item.unit).label
    return build_error_response(
        "quantity_negative",
        f"У холодильнику лише {available.normalize():f} {unit_label}.",
        status.HTTP_400_BAD_REQUEST,
        available=str(available),
    )
