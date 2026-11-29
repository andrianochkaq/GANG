"""Products models: the shared catalog and the food in each fridge.

The catalog belongs to nobody: every fridge picks products from it. A
catalog product knows its category, the unit it is usually counted in,
its nutrition per 100 g and how long it usually keeps. Product names are
searched by similarity, so ``name`` has a trigram index (the ``pg_trgm``
extension is enabled in the first migration).

A fridge item is one product in one fridge. Its quantity is never zero or
negative: an item that is used up is removed. Every change of quantity is
written to ``StockMovement``, which outlives the item (rules live in
``services/stock.py``).
"""

import uuid
from decimal import Decimal

from django.conf import settings
from django.contrib.postgres.indexes import GinIndex
from django.core.exceptions import ValidationError
from django.core.validators import (
    MaxValueValidator,
    MinValueValidator,
    RegexValidator,
)
from django.db import models
from django.utils import timezone

from .validators import validate_aliases

BARCODE_MAX_LENGTH = 14

MAX_KCAL_PER_100G = 900
MAX_NUTRIENT_GRAMS_PER_100G = 100


class ProductUnit(models.TextChoices):
    """Units a product can be counted in (see docs/architecture.md)."""

    GRAM = "g", "г"
    KILOGRAM = "kg", "кг"
    MILLILITER = "ml", "мл"
    LITER = "l", "л"
    PIECE = "pcs", "шт"
    PACK = "pack", "уп"


class MeasureUnit(models.TextChoices):
    """Kitchen spoons a verified conversion is given in."""

    TEASPOON = "tsp", "чайна ложка"
    TABLESPOON = "tbsp", "столова ложка"


class Category(models.Model):
    """A group of catalog products, for example dairy or vegetables."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    slug = models.SlugField(max_length=40, unique=True)
    name = models.CharField(max_length=60, unique=True)
    sort_order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "name"]
        verbose_name_plural = "categories"

    def __str__(self):
        return self.name


def _build_nutrient_field(maximum):
    """Return a field for an amount per 100 g with one decimal place."""
    return models.DecimalField(
        max_digits=4,
        decimal_places=1,
        validators=[MinValueValidator(0), MaxValueValidator(maximum)],
    )


class CatalogProduct(models.Model):
    """A common product with its Ukrainian name and nutrition per 100 g."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=120, unique=True)
    aliases = models.JSONField(
        default=list,
        blank=True,
        validators=[validate_aliases],
    )
    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        related_name="products",
    )
    default_unit = models.CharField(
        max_length=4,
        choices=ProductUnit.choices,
        default=ProductUnit.GRAM,
    )
    kcal_per_100g = _build_nutrient_field(MAX_KCAL_PER_100G)
    protein_per_100g = _build_nutrient_field(MAX_NUTRIENT_GRAMS_PER_100G)
    fat_per_100g = _build_nutrient_field(MAX_NUTRIENT_GRAMS_PER_100G)
    carbs_per_100g = _build_nutrient_field(MAX_NUTRIENT_GRAMS_PER_100G)
    default_shelf_days = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1)],
    )
    grams_per_piece = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1)],
    )
    density_g_per_ml = models.DecimalField(
        max_digits=5,
        decimal_places=3,
        null=True,
        blank=True,
        validators=[MinValueValidator(Decimal("0.001"))],
    )
    barcode = models.CharField(
        max_length=BARCODE_MAX_LENGTH,
        unique=True,
        null=True,
        blank=True,
        validators=[RegexValidator(r"^\d{8,14}$", "Штрихкод має містити 8–14 цифр.")],
    )

    class Meta:
        ordering = ["name"]
        indexes = [
            GinIndex(
                fields=["name"],
                name="catalog_product_name_trgm",
                opclasses=["gin_trgm_ops"],
            ),
        ]

    def __str__(self):
        return self.name

    def clean(self):
        if self.default_unit == ProductUnit.PIECE and self.grams_per_piece is None:
            raise ValidationError(
                {"grams_per_piece": "Для штучного продукту вкажіть вагу штуки."}
            )


class MeasurementConversion(models.Model):
    """What one spoon of a catalog product weighs, from a reference table.

    A row exists only for a verified value; ``source`` names the table it
    came from. Nothing here is estimated or generated (see
    ``chef/services/hints.py``, which shows a hint only for products that
    have a row).
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    catalog_product = models.ForeignKey(
        CatalogProduct,
        on_delete=models.CASCADE,
        related_name="measurement_conversions",
    )
    name_genitive = models.CharField(max_length=60)
    measure = models.CharField(max_length=4, choices=MeasureUnit.choices)
    grams_per_measure = models.DecimalField(
        max_digits=5,
        decimal_places=1,
        validators=[MinValueValidator(Decimal("0.1"))],
    )
    source = models.CharField(max_length=120)

    class Meta:
        ordering = ["catalog_product__name", "measure"]
        constraints = [
            models.UniqueConstraint(
                fields=["catalog_product", "measure"],
                name="measurement_conversion_unique_measure",
            ),
        ]

    def __str__(self):
        return f"{self.catalog_product}: {self.grams_per_measure} г / {self.measure}"


class StockReason(models.TextChoices):
    """Why a quantity changed."""

    MANUAL = "manual", "Вручну"
    CALORIES = "calories", "Підрахунок калорій"
    RECIPE = "recipe", "Рецепт"
    RECEIPT = "receipt", "Чек"
    SHOPPING = "shopping", "Список покупок"


class FridgeItem(models.Model):
    """One product in one fridge, with how much of it is left."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    fridge = models.ForeignKey(
        "fridges.Fridge",
        on_delete=models.CASCADE,
        related_name="items",
    )
    name = models.CharField(max_length=120)
    catalog_product = models.ForeignKey(
        CatalogProduct,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="fridge_items",
    )
    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        related_name="fridge_items",
    )
    quantity = models.DecimalField(max_digits=12, decimal_places=3)
    unit = models.CharField(max_length=4, choices=ProductUnit.choices)
    expires_at = models.DateField(null=True, blank=True)
    opened_at = models.DateField(null=True, blank=True)
    added_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["name", "id"]
        indexes = [
            GinIndex(
                fields=["name"],
                name="fridge_item_name_trgm",
                opclasses=["gin_trgm_ops"],
            ),
            # The list of a fridge: filter by fridge, page by name.
            models.Index(
                fields=["fridge", "name", "id"],
                name="fridge_item_fridge_name",
            ),
            # Use First and expiry reminders look at one fridge by date.
            models.Index(
                fields=["fridge", "expires_at"],
                name="fridge_item_fridge_expiry",
            ),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(quantity__gt=0),
                name="products_fridgeitem_quantity_positive",
            ),
        ]

    def __str__(self):
        return self.name


class StockMovement(models.Model):
    """One change of quantity. It stays after the item is removed.

    ``item_name`` and ``unit`` are copied from the item, so the history
    still reads well once the item is gone (``item`` is then empty).
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    fridge = models.ForeignKey(
        "fridges.Fridge",
        on_delete=models.CASCADE,
        related_name="stock_movements",
    )
    item = models.ForeignKey(
        FridgeItem,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="movements",
    )
    item_name = models.CharField(max_length=120)
    unit = models.CharField(max_length=4, choices=ProductUnit.choices)
    delta = models.DecimalField(max_digits=12, decimal_places=3)
    quantity_after = models.DecimalField(max_digits=12, decimal_places=3)
    reason = models.CharField(max_length=8, choices=StockReason.choices)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-at", "-id"]
        indexes = [
            # The activity list: the newest changes of one fridge.
            models.Index(
                fields=["fridge", "-at", "-id"],
                name="stock_move_fridge_recent",
            ),
            # The latest change of each item on the list of items.
            models.Index(
                fields=["item", "-at", "-id"],
                name="stock_move_item_recent",
            ),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(quantity_after__gte=0),
                name="products_stockmovement_quantity_after_not_negative",
            ),
        ]

    def __str__(self):
        return f"{self.item_name}: {self.delta}"


class WriteOff(models.Model):
    """One write-off request: several items taken out together.

    It is kept for a short time so that the whole request can be undone
    (see ``services/stock.py``). ``undone_at`` is set once it was undone.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    fridge = models.ForeignKey(
        "fridges.Fridge",
        on_delete=models.CASCADE,
        related_name="write_offs",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    reason = models.CharField(max_length=8, choices=StockReason.choices)
    created_at = models.DateTimeField(default=timezone.now)
    undone_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"{self.reason} {self.created_at:%Y-%m-%d %H:%M:%S}"


class WriteOffLine(models.Model):
    """What one write-off took out of one item.

    The item may be gone by now (used up), so the line keeps a copy of
    everything needed to bring it back with the same id.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    write_off = models.ForeignKey(
        WriteOff,
        on_delete=models.CASCADE,
        related_name="lines",
    )
    position = models.PositiveSmallIntegerField()
    source_item_id = models.UUIDField()
    name = models.CharField(max_length=120)
    catalog_product = models.ForeignKey(
        CatalogProduct,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        related_name="+",
    )
    unit = models.CharField(max_length=4, choices=ProductUnit.choices)
    quantity_removed = models.DecimalField(max_digits=12, decimal_places=3)
    is_item_removed = models.BooleanField(default=False)
    expires_at = models.DateField(null=True, blank=True)
    opened_at = models.DateField(null=True, blank=True)
    added_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    item_created_at = models.DateTimeField()

    class Meta:
        ordering = ["position"]
        constraints = [
            models.UniqueConstraint(
                fields=["write_off", "position"],
                name="products_writeoffline_unique_position",
            ),
        ]

    def __str__(self):
        return f"{self.name}: {self.quantity_removed}"
