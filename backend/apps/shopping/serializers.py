"""Serializers of the shopping lists API."""

from decimal import Decimal

from rest_framework import serializers

from apps.products.models import CatalogProduct, ProductUnit
from apps.products.serializers import FridgeItemSerializer

from .models import ShoppingItem, ShoppingList
from .services.lists import START_CHOICES, START_COPY, START_EMPTY

LIST_NAME_MAX_LENGTH = 100
ITEM_NAME_MAX_LENGTH = 120
MIN_QUANTITY = Decimal("0.001")


def _build_quantity_field(**options):
    return serializers.DecimalField(
        max_digits=10,
        decimal_places=3,
        min_value=MIN_QUANTITY,
        **options,
    )


class ShoppingItemSerializer(serializers.ModelSerializer):
    """An item as the client sees it."""

    class Meta:
        model = ShoppingItem
        fields = [
            "id",
            "name",
            "catalog_product",
            "quantity",
            "unit",
            "is_bought",
            "bought_by",
            "source_recipe_id",
            "position",
            "created_at",
        ]
        read_only_fields = fields


class ShoppingListSerializer(serializers.ModelSerializer):
    """A list with how many items it has and how many are bought."""

    item_count = serializers.IntegerField(read_only=True)
    bought_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = ShoppingList
        fields = [
            "id",
            "name",
            "is_archived",
            "created_by",
            "created_at",
            "item_count",
            "bought_count",
        ]
        read_only_fields = fields


class ShoppingListDetailSerializer(ShoppingListSerializer):
    """A list together with its items, in their order."""

    items = ShoppingItemSerializer(many=True, read_only=True)

    class Meta(ShoppingListSerializer.Meta):
        fields = [*ShoppingListSerializer.Meta.fields, "items"]
        read_only_fields = fields


class ShoppingListCreateSerializer(serializers.Serializer):
    """A new list: empty, from Use First, or a copy of ``copy_from``."""

    name = serializers.CharField(max_length=LIST_NAME_MAX_LENGTH)
    start = serializers.ChoiceField(choices=START_CHOICES, default=START_EMPTY)
    copy_from = serializers.UUIDField(required=False)

    def validate(self, attrs):
        if attrs["start"] == START_COPY and "copy_from" not in attrs:
            raise serializers.ValidationError(
                {"copy_from": ["Вкажіть список, який треба скопіювати."]}
            )
        return attrs


class ShoppingListUpdateSerializer(serializers.Serializer):
    """Rename and/or archive; send only the fields that change."""

    name = serializers.CharField(max_length=LIST_NAME_MAX_LENGTH, required=False)
    is_archived = serializers.BooleanField(required=False)


class ShoppingItemCreateSerializer(serializers.Serializer):
    """One item to add. Give a name, a catalog product, or both.

    Without a name the catalog name is used, and without a unit the catalog
    unit. Without a catalog product the unit is required. The quantity
    defaults to 1.
    """

    name = serializers.CharField(max_length=ITEM_NAME_MAX_LENGTH, required=False)
    catalog_product = serializers.PrimaryKeyRelatedField(
        queryset=CatalogProduct.objects.all(),
        required=False,
        allow_null=True,
    )
    quantity = _build_quantity_field(default=Decimal(1))
    unit = serializers.ChoiceField(choices=ProductUnit.choices, required=False)
    source_recipe_id = serializers.UUIDField(required=False, allow_null=True)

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


class ShoppingItemUpdateSerializer(serializers.Serializer):
    """Fields of an item that can change; send only the ones that do."""

    name = serializers.CharField(max_length=ITEM_NAME_MAX_LENGTH, required=False)
    catalog_product = serializers.PrimaryKeyRelatedField(
        queryset=CatalogProduct.objects.all(),
        required=False,
        allow_null=True,
    )
    quantity = _build_quantity_field(required=False)
    unit = serializers.ChoiceField(choices=ProductUnit.choices, required=False)
    is_bought = serializers.BooleanField(required=False)


class ShoppingItemReorderSerializer(serializers.Serializer):
    """Every item id of the list, in the new order."""

    item_ids = serializers.ListField(child=serializers.UUIDField())


class ShoppingItemReorderResponseSerializer(serializers.Serializer):
    items = ShoppingItemSerializer(many=True)


class ShoppingMoveResponseSerializer(serializers.Serializer):
    """The fridge items that the bought items became."""

    items = FridgeItemSerializer(many=True)
