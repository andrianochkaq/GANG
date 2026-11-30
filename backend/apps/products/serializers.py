"""Serializers of the fridge items API."""

from datetime import datetime
from decimal import Decimal

from rest_framework import serializers

from .models import (
    CatalogProduct,
    Category,
    FridgeItem,
    ProductUnit,
    StockMovement,
    StockReason,
    WriteOff,
    WriteOffLine,
)
from .services.barcode import SOURCE_CATALOG, SOURCE_OPEN_FOOD_FACTS
from .services.stock import UNDO_WINDOW
from .services.suggestions import SuggestionSource

NAME_MAX_LENGTH = 120
MIN_QUANTITY = Decimal("0.001")
MAX_BULK_ITEMS = 100
ACTIVITY_KIND_ADDED = "added"
ACTIVITY_KIND_INCREASED = "increased"
ACTIVITY_KIND_DECREASED = "decreased"
ACTIVITY_KIND_REMOVED = "removed"
WRITE_OFF_REASONS = [
    (StockReason.RECIPE.value, StockReason.RECIPE.label),
    (StockReason.CALORIES.value, StockReason.CALORIES.label),
    (StockReason.MANUAL.value, StockReason.MANUAL.label),
]


def _build_quantity_field():
    return serializers.DecimalField(
        max_digits=10,
        decimal_places=3,
        min_value=MIN_QUANTITY,
    )


def _build_reason_field():
    return serializers.ChoiceField(
        choices=StockReason.choices,
        default=StockReason.MANUAL,
    )


def read_user_name(user):
    """The name to show for a user: their name, else their nickname."""
    if user is None:
        return ""
    return user.name or user.nickname


def find_last_movement(item):
    """The latest change of the item's quantity, or ``None`` without history.

    A list view loads it for every item at once into ``recent_movements``;
    anywhere else it is read here, once per item.
    """
    recent_movements = getattr(item, "recent_movements", None)
    if recent_movements is None:
        recent_movements = list(item.movements.select_related("user")[:1])
        item.recent_movements = recent_movements
    return recent_movements[0] if recent_movements else None


class FridgeItemSerializer(serializers.ModelSerializer):
    """A fridge item as the client sees it.

    ``added_by`` is who put it in. ``last_changed_by`` and
    ``last_changed_at`` come from the quantity history; they are empty for
    an item with no history, or whose last change was made by a user who
    is gone.
    """

    category = serializers.SlugRelatedField(slug_field="slug", read_only=True)
    added_by_name = serializers.SerializerMethodField()
    last_changed_by = serializers.SerializerMethodField()
    last_changed_by_name = serializers.SerializerMethodField()
    last_changed_at = serializers.SerializerMethodField()

    class Meta:
        model = FridgeItem
        fields = [
            "id",
            "name",
            "catalog_product",
            "category",
            "quantity",
            "unit",
            "expires_at",
            "opened_at",
            "added_by",
            "added_by_name",
            "last_changed_by",
            "last_changed_by_name",
            "last_changed_at",
            "created_at",
        ]
        read_only_fields = fields

    def get_added_by_name(self, item) -> str:
        return read_user_name(item.added_by)

    def get_last_changed_by(self, item) -> str | None:
        movement = find_last_movement(item)
        if movement is None or movement.user_id is None:
            return None
        return str(movement.user_id)

    def get_last_changed_by_name(self, item) -> str:
        movement = find_last_movement(item)
        return "" if movement is None else read_user_name(movement.user)

    def get_last_changed_at(self, item) -> datetime | None:
        movement = find_last_movement(item)
        return None if movement is None else movement.at


class FridgeItemLineSerializer(serializers.Serializer):
    """One product to add. Give a name, a catalog product, or both.

    Without a name the catalog name is used, and without a unit the catalog
    unit. Without a category the product's category is used, or «Інше».
    """

    name = serializers.CharField(max_length=NAME_MAX_LENGTH, required=False)
    catalog_product = serializers.PrimaryKeyRelatedField(
        queryset=CatalogProduct.objects.all(),
        required=False,
        allow_null=True,
    )
    category = serializers.SlugRelatedField(
        slug_field="slug",
        queryset=Category.objects.all(),
        required=False,
        allow_null=True,
    )
    quantity = _build_quantity_field()
    unit = serializers.ChoiceField(choices=ProductUnit.choices, required=False)
    expires_at = serializers.DateField(required=False, allow_null=True)
    opened_at = serializers.DateField(required=False, allow_null=True)

    def validate(self, attrs):
        catalog_product = attrs.get("catalog_product")
        errors = {}
        if "name" not in attrs:
            if catalog_product is None:
                errors["name"] = ["Вкажіть назву або виберіть продукт із каталогу."]
            else:
                attrs["name"] = catalog_product.name
        if "unit" not in attrs:
            if catalog_product is None:
                errors["unit"] = ["Вкажіть одиницю виміру."]
            else:
                attrs["unit"] = catalog_product.default_unit
        if errors:
            raise serializers.ValidationError(errors)
        return attrs


class FridgeItemCreateSerializer(FridgeItemLineSerializer):
    """A single product to add, with the reason for the new quantity."""

    reason = _build_reason_field()


class FridgeItemBulkSerializer(serializers.Serializer):
    """Several products added together (receipts, shopping lists)."""

    reason = _build_reason_field()
    items = FridgeItemLineSerializer(
        many=True,
        allow_empty=False,
        max_length=MAX_BULK_ITEMS,
    )


class FridgeItemUpdateSerializer(serializers.Serializer):
    """Fields of an item that can change; send only the ones that do.

    A new ``quantity`` is the amount left now and must be above zero; to
    use an item up, consume it or delete it. The unit cannot change.
    """

    name = serializers.CharField(max_length=NAME_MAX_LENGTH, required=False)
    catalog_product = serializers.PrimaryKeyRelatedField(
        queryset=CatalogProduct.objects.all(),
        required=False,
        allow_null=True,
    )
    category = serializers.SlugRelatedField(
        slug_field="slug",
        queryset=Category.objects.all(),
        required=False,
    )
    quantity = serializers.DecimalField(
        max_digits=10,
        decimal_places=3,
        min_value=MIN_QUANTITY,
        required=False,
    )
    expires_at = serializers.DateField(required=False, allow_null=True)
    opened_at = serializers.DateField(required=False, allow_null=True)
    reason = _build_reason_field()


class FridgeItemConsumeSerializer(serializers.Serializer):
    """How much to take out of an item, in any unit that converts to its own."""

    amount = _build_quantity_field()
    unit = serializers.ChoiceField(choices=ProductUnit.choices, required=False)
    reason = _build_reason_field()


class FridgeItemBulkResponseSerializer(serializers.Serializer):
    items = FridgeItemSerializer(many=True)


class UseFirstListSerializer(serializers.Serializer):
    """Up to 50 items, the most urgent first."""

    items = FridgeItemSerializer(many=True)


class FridgeItemConsumeResponseSerializer(serializers.Serializer):
    """The item after the change; empty when it was used up and removed."""

    removed = serializers.BooleanField()
    item = FridgeItemSerializer(allow_null=True)


class ProductSuggestionQuerySerializer(serializers.Serializer):
    """The text typed so far; no text gives no suggestions."""

    q = serializers.CharField(
        max_length=NAME_MAX_LENGTH,
        allow_blank=True,
        default="",
    )


class ProductSuggestionSerializer(serializers.Serializer):
    """One name offered while typing.

    ``source`` says whether the fridge already has it. ``unit``, ``category``
    (a slug) and ``catalog_product`` are what the add request needs.
    ``grams_per_piece`` is the weight of one piece, empty when unknown.
    """

    source = serializers.ChoiceField(choices=SuggestionSource.choices)
    name = serializers.CharField()
    unit = serializers.ChoiceField(choices=ProductUnit.choices)
    category = serializers.CharField()
    catalog_product = serializers.UUIDField(allow_null=True)
    grams_per_piece = serializers.IntegerField(allow_null=True)


class ProductSuggestionListSerializer(serializers.Serializer):
    suggestions = ProductSuggestionSerializer(many=True)


class FridgeActivitySerializer(serializers.ModelSerializer):
    """One change of a quantity in the fridge, for the activity list.

    ``kind`` says what happened: ``added`` (a new item), ``increased``,
    ``decreased`` or ``removed`` (nothing is left). ``item`` is empty once
    the item is removed; ``item_name`` and ``unit`` still tell what it was.
    """

    kind = serializers.SerializerMethodField()
    user_name = serializers.SerializerMethodField()

    class Meta:
        model = StockMovement
        fields = [
            "id",
            "item",
            "item_name",
            "unit",
            "delta",
            "quantity_after",
            "reason",
            "kind",
            "user",
            "user_name",
            "at",
        ]
        read_only_fields = fields

    def get_kind(self, movement) -> str:
        if movement.quantity_after == 0:
            return ACTIVITY_KIND_REMOVED
        if movement.delta > 0 and movement.quantity_after == movement.delta:
            return ACTIVITY_KIND_ADDED
        if movement.delta > 0:
            return ACTIVITY_KIND_INCREASED
        return ACTIVITY_KIND_DECREASED

    def get_user_name(self, movement) -> str:
        return read_user_name(movement.user)


class FridgeActivityListSerializer(serializers.Serializer):
    """The latest changes in a fridge, the newest first."""

    activity = FridgeActivitySerializer(many=True)


class WriteOffLineCreateSerializer(serializers.Serializer):
    """How much to take out of one item, in any unit that converts to its own."""

    item = serializers.UUIDField()
    amount = _build_quantity_field()
    unit = serializers.ChoiceField(choices=ProductUnit.choices, required=False)


class WriteOffCreateSerializer(serializers.Serializer):
    """Several items to take out together, and why."""

    reason = serializers.ChoiceField(choices=WRITE_OFF_REASONS)
    items = WriteOffLineCreateSerializer(
        many=True,
        allow_empty=False,
        max_length=MAX_BULK_ITEMS,
    )


class WriteOffLineSerializer(serializers.ModelSerializer):
    """What was taken out of one item, in the item's own unit."""

    item = serializers.UUIDField(source="source_item_id", read_only=True)
    quantity = serializers.DecimalField(
        source="quantity_removed",
        max_digits=12,
        decimal_places=3,
        read_only=True,
    )

    class Meta:
        model = WriteOffLine
        fields = ["item", "name", "quantity", "unit", "is_item_removed"]
        read_only_fields = fields


class WriteOffSerializer(serializers.ModelSerializer):
    """A write-off; it can be undone until ``undo_until``."""

    lines = WriteOffLineSerializer(many=True, read_only=True)
    undo_until = serializers.SerializerMethodField()

    class Meta:
        model = WriteOff
        fields = ["id", "reason", "created_at", "undo_until", "lines"]
        read_only_fields = fields

    def get_undo_until(self, write_off):
        return write_off.created_at + UNDO_WINDOW


class WriteOffUndoResponseSerializer(serializers.Serializer):
    """The items as they are after the undo."""

    items = FridgeItemSerializer(many=True)


class BarcodeAttributionSerializer(serializers.Serializer):
    """Credit that the license of Open Food Facts (ODbL) asks to show."""

    source = serializers.CharField()
    license = serializers.CharField()
    license_url = serializers.URLField()
    url = serializers.URLField()


class BarcodeProductSerializer(serializers.Serializer):
    """The product behind a barcode, as the add product form needs it.

    ``source`` says where it came from. ``category`` is a slug (empty when
    the category is unknown) and ``catalog_product`` is set only for our own
    catalog. ``attribution`` is set only for Open Food Facts.
    """

    barcode = serializers.CharField()
    name = serializers.CharField()
    category = serializers.CharField(allow_null=True)
    unit = serializers.ChoiceField(choices=ProductUnit.choices)
    kcal_per_100g = serializers.DecimalField(
        max_digits=5, decimal_places=1, allow_null=True
    )
    protein_per_100g = serializers.DecimalField(
        max_digits=5, decimal_places=1, allow_null=True
    )
    fat_per_100g = serializers.DecimalField(
        max_digits=5, decimal_places=1, allow_null=True
    )
    carbs_per_100g = serializers.DecimalField(
        max_digits=5, decimal_places=1, allow_null=True
    )
    source = serializers.ChoiceField(
        choices=[
            (SOURCE_CATALOG, "Каталог"),
            (SOURCE_OPEN_FOOD_FACTS, "Open Food Facts"),
        ]
    )
    catalog_product = serializers.UUIDField(allow_null=True)
    attribution = BarcodeAttributionSerializer(allow_null=True)
