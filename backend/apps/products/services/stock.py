"""Stock rules: add, change, consume and remove fridge items.

Every function that changes stock runs in one transaction and locks the
fridge row first, so two people changing the same fridge at once wait for
each other and the quantities add up. The rules:

* a quantity is never zero or negative: an item that is used up is removed;
* every change of quantity writes exactly one ``StockMovement``;
* adding a product that is already in the fridge with the same unit and
  expiry date raises its quantity instead of making a second item;
* a write-off takes several items out in one transaction and can be undone
  for ``UNDO_WINDOW`` after it was made.
"""

from dataclasses import dataclass
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.fridges.models import Fridge
from apps.products.models import (
    Category,
    FridgeItem,
    StockMovement,
    StockReason,
    WriteOff,
    WriteOffLine,
)
from apps.products.services.units import UnitConversionError, convert_quantity

OTHER_CATEGORY_SLUG = "other"
UNDO_WINDOW = timedelta(seconds=10)


class QuantityBelowZeroError(Exception):
    """More was taken out than the fridge holds."""

    def __init__(self, available):
        super().__init__(f"Only {available} is left.")
        self.available = available


class CategoryRequiredError(Exception):
    """No category was given and none can be worked out."""


class ItemNotFoundError(Exception):
    """The item is gone: someone removed it a moment ago."""


class WriteOffLineError(Exception):
    """One line of a write-off cannot be done, so nothing was written off.

    ``position`` is the line's place in the request, ``cause`` the error it
    ran into and ``item`` the fridge item of the line (empty when the item
    does not exist).
    """

    def __init__(self, position, cause, item=None):
        super().__init__(f"Line {position}: {cause}")
        self.position = position
        self.cause = cause
        self.item = item


class WriteOffAlreadyUndoneError(Exception):
    """The write-off was undone before."""


class WriteOffExpiredError(Exception):
    """The time to undo the write-off has passed."""


@dataclass(frozen=True)
class AddedItem:
    """An item after an add, and whether the add made it or raised it."""

    item: FridgeItem
    is_new: bool


def filter_items(items, category_slug=None, search=None):
    """Narrow a queryset of fridge items by category slug and name text."""
    if category_slug:
        items = items.filter(category__slug=category_slug)
    if search and search.strip():
        items = items.filter(name__icontains=search.strip())
    return items


def add_item(
    fridge,
    user,
    *,
    name,
    quantity,
    unit,
    catalog_product=None,
    category=None,
    expires_at=None,
    opened_at=None,
    reason=StockReason.MANUAL,
):
    """Add a product to the fridge; see the module text for merging."""
    with transaction.atomic():
        _lock_fridge(fridge)
        return _add_locked(
            fridge,
            user,
            reason,
            name=name,
            quantity=quantity,
            unit=unit,
            catalog_product=catalog_product,
            category=category,
            expires_at=expires_at,
            opened_at=opened_at,
        )


def add_items(fridge, user, lines, reason=StockReason.MANUAL):
    """Add several products in one transaction: all of them or none.

    Each line is a dict with the arguments of ``add_item`` (without
    ``reason``). Two lines that match merge into one item.
    """
    with transaction.atomic():
        _lock_fridge(fridge)
        added = [_add_locked(fridge, user, reason, **line) for line in lines]
        # An item that several lines touched must show its final quantity.
        final_items = FridgeItem.objects.select_related("category").in_bulk(
            [entry.item.pk for entry in added]
        )
        return [
            AddedItem(item=final_items[entry.item.pk], is_new=entry.is_new)
            for entry in added
        ]


def update_item(item, user, *, reason=StockReason.MANUAL, **changes):
    """Change fields of an item; a new quantity writes one movement.

    ``changes`` may hold name, catalog_product, category, quantity,
    expires_at and opened_at. The unit cannot change here (see FC-306).
    """
    with transaction.atomic():
        _lock_fridge(item.fridge)
        locked_item = _lock_item(item)
        old_quantity = locked_item.quantity
        for field_name, value in changes.items():
            setattr(locked_item, field_name, value)
        locked_item.save()
        delta = locked_item.quantity - old_quantity
        if delta != 0:
            _record_movement(locked_item, user, delta, locked_item.quantity, reason)
        return locked_item


def consume_item(item, user, amount, reason=StockReason.MANUAL, unit=None):
    """Take an amount out of an item.

    ``unit`` is the unit of ``amount``; it defaults to the item's own unit
    and any unit that converts to it is accepted (``UnitConversionError``
    otherwise). The movement is written in the item's unit.

    Returns the item, or ``None`` when nothing is left and the item was
    removed. Asking for more than the item holds raises
    ``QuantityBelowZeroError`` and changes nothing.
    """
    with transaction.atomic():
        _lock_fridge(item.fridge)
        locked_item = _lock_item(item)
        if unit is not None:
            amount = convert_quantity(
                amount, unit, locked_item.unit, locked_item.catalog_product
            )
            if amount <= 0:
                raise UnitConversionError(unit, locked_item.unit)
        if amount > locked_item.quantity:
            raise QuantityBelowZeroError(locked_item.quantity)
        locked_item.quantity -= amount
        _record_movement(locked_item, user, -amount, locked_item.quantity, reason)
        if locked_item.quantity == 0:
            locked_item.delete()
            return None
        locked_item.save(update_fields=["quantity"])
        return locked_item


def delete_item(item, user):
    """Remove an item and whatever is left of it, and record that."""
    with transaction.atomic():
        _lock_fridge(item.fridge)
        locked_item = _lock_item(item)
        _record_movement(
            locked_item, user, -locked_item.quantity, 0, StockReason.MANUAL
        )
        locked_item.delete()


def write_off(fridge, user, lines, reason):
    """Take several items out in one transaction: all of them or none.

    Each line is a dict with ``item`` (an item id of this fridge),
    ``amount`` and, optionally, ``unit``; units convert as in
    ``consume_item``. The first line that cannot be done raises
    ``WriteOffLineError`` and nothing at all is changed.

    Returns the ``WriteOff``, which can be undone with
    ``undo_write_off`` while ``UNDO_WINDOW`` lasts.
    """
    with transaction.atomic():
        _lock_fridge(fridge)
        record = WriteOff.objects.create(fridge=fridge, user=user, reason=reason)
        for position, line in enumerate(lines):
            _write_off_line(record, position, line)
        return record


def undo_write_off(record, user):
    """Put back everything a write-off took out, within ``UNDO_WINDOW``.

    Items that were used up come back with their old id, expiry and
    category. Raises ``WriteOffAlreadyUndoneError`` or
    ``WriteOffExpiredError`` and changes nothing. Returns the items as
    they are now.
    """
    with transaction.atomic():
        _lock_fridge(record.fridge)
        locked_record = WriteOff.objects.select_for_update().get(pk=record.pk)
        now = timezone.now()
        if locked_record.undone_at is not None:
            raise WriteOffAlreadyUndoneError
        if now > locked_record.created_at + UNDO_WINDOW:
            raise WriteOffExpiredError
        restored_ids = []
        # Last line first: a later line saw the item as the earlier one left it.
        for line in locked_record.lines.order_by("-position"):
            restored_ids.append(_restore_line(locked_record, line, user))
        locked_record.undone_at = now
        locked_record.save(update_fields=["undone_at"])
        items_by_id = FridgeItem.objects.select_related("category").in_bulk(
            restored_ids
        )
        unique_ids = dict.fromkeys(reversed(restored_ids))
        return [items_by_id[item_id] for item_id in unique_ids]


def _write_off_line(record, position, line):
    item = FridgeItem.objects.filter(fridge=record.fridge, pk=line["item"]).first()
    try:
        if item is None:
            raise ItemNotFoundError
        quantity_before = item.quantity
        remaining_item = consume_item(
            item,
            record.user,
            line["amount"],
            reason=record.reason,
            unit=line.get("unit"),
        )
    except (ItemNotFoundError, QuantityBelowZeroError, UnitConversionError) as error:
        raise WriteOffLineError(position, error, item) from error
    quantity_after = 0 if remaining_item is None else remaining_item.quantity
    return WriteOffLine.objects.create(
        write_off=record,
        position=position,
        source_item_id=item.pk,
        name=item.name,
        catalog_product=item.catalog_product,
        category=item.category,
        unit=item.unit,
        quantity_removed=quantity_before - quantity_after,
        is_item_removed=remaining_item is None,
        expires_at=item.expires_at,
        opened_at=item.opened_at,
        added_by=item.added_by,
        item_created_at=item.created_at,
    )


def _restore_line(record, line, user):
    item = (
        FridgeItem.objects.select_for_update()
        .filter(fridge=record.fridge, pk=line.source_item_id)
        .first()
    )
    if item is None:
        item = FridgeItem.objects.create(
            id=line.source_item_id,
            fridge=record.fridge,
            name=line.name,
            catalog_product=line.catalog_product,
            category=line.category,
            quantity=line.quantity_removed,
            unit=line.unit,
            expires_at=line.expires_at,
            opened_at=line.opened_at,
            added_by=line.added_by,
            created_at=line.item_created_at,
        )
    else:
        item.quantity += line.quantity_removed
        item.save(update_fields=["quantity"])
    _record_movement(item, user, line.quantity_removed, item.quantity, record.reason)
    return item.pk


def _lock_fridge(fridge):
    Fridge.objects.select_for_update().get(pk=fridge.pk)


def _lock_item(item):
    try:
        return FridgeItem.objects.select_for_update().get(pk=item.pk)
    except FridgeItem.DoesNotExist as error:
        raise ItemNotFoundError from error


def _add_locked(
    fridge,
    user,
    reason,
    *,
    name,
    quantity,
    unit,
    catalog_product=None,
    category=None,
    expires_at=None,
    opened_at=None,
):
    existing_item = _find_same_item(fridge, name, catalog_product, unit, expires_at)
    if existing_item is not None:
        existing_item.quantity += quantity
        existing_item.save(update_fields=["quantity"])
        _record_movement(existing_item, user, quantity, existing_item.quantity, reason)
        return AddedItem(item=existing_item, is_new=False)
    item = FridgeItem.objects.create(
        fridge=fridge,
        name=name,
        catalog_product=catalog_product,
        category=_resolve_category(category, catalog_product),
        quantity=quantity,
        unit=unit,
        expires_at=expires_at,
        opened_at=opened_at,
        added_by=user,
    )
    _record_movement(item, user, quantity, item.quantity, reason)
    return AddedItem(item=item, is_new=True)


def _find_same_item(fridge, name, catalog_product, unit, expires_at):
    """Find the item a new product would merge into, if there is one."""
    items = FridgeItem.objects.select_for_update().filter(
        fridge=fridge,
        unit=unit,
        expires_at=expires_at,
    )
    if catalog_product is not None:
        items = items.filter(catalog_product=catalog_product)
    else:
        items = items.filter(catalog_product__isnull=True, name__iexact=name)
    return items.order_by("created_at", "id").first()


def _resolve_category(category, catalog_product):
    """Use the category given, else the product's, else «Інше»."""
    if category is not None:
        return category
    if catalog_product is not None:
        return catalog_product.category
    other_category = Category.objects.filter(slug=OTHER_CATEGORY_SLUG).first()
    if other_category is None:
        raise CategoryRequiredError
    return other_category


def _record_movement(item, user, delta, quantity_after, reason):
    return StockMovement.objects.create(
        fridge_id=item.fridge_id,
        item=item,
        item_name=item.name,
        unit=item.unit,
        delta=delta,
        quantity_after=quantity_after,
        reason=reason,
        user=user,
    )
