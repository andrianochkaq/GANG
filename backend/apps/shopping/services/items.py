"""Shopping item rules: add, change, delete, reorder, move to the fridge.

Every change runs in one transaction and locks the list row first, so two
people changing the same list wait for each other. Moving bought items
into the fridge uses the stock service, so each of them is recorded in the
fridge history with the reason ``shopping``.
"""

from django.db import transaction
from django.db.models import Max

from apps.products.models import StockReason
from apps.products.services.stock import add_items
from apps.shopping.models import ShoppingItem
from apps.shopping.services.lists import lock_open_list


class ShoppingItemNotFoundError(Exception):
    """The item is gone: someone removed it a moment ago."""


class InvalidOrderError(Exception):
    """The new order does not list every item of the list exactly once."""


class NothingBoughtError(Exception):
    """No item of the list is ticked off, so there is nothing to move."""


def add_shopping_item(
    shopping_list,
    *,
    name,
    quantity,
    unit,
    catalog_product=None,
    source_recipe_id=None,
):
    """Add an item at the end of the list."""
    with transaction.atomic():
        locked_list = lock_open_list(shopping_list)
        last_position = locked_list.items.aggregate(last=Max("position"))["last"]
        return ShoppingItem.objects.create(
            shopping_list=locked_list,
            name=name,
            catalog_product=catalog_product,
            quantity=quantity,
            unit=unit,
            source_recipe_id=source_recipe_id,
            position=0 if last_position is None else last_position + 1,
        )


def update_shopping_item(item, user, **changes):
    """Change fields of an item.

    ``is_bought`` also sets who bought it: the user when ticked, nobody
    when ticked off again.
    """
    with transaction.atomic():
        lock_open_list(item.shopping_list)
        locked_item = _lock_item(item)
        for field_name, value in changes.items():
            setattr(locked_item, field_name, value)
        if "is_bought" in changes:
            locked_item.bought_by = user if changes["is_bought"] else None
        locked_item.save()
        return locked_item


def delete_shopping_item(item):
    """Remove an item from its list."""
    with transaction.atomic():
        lock_open_list(item.shopping_list)
        _lock_item(item).delete()


def reorder_shopping_items(shopping_list, item_ids):
    """Put the items in the given order; every item must appear once."""
    with transaction.atomic():
        locked_list = lock_open_list(shopping_list)
        items = list(locked_list.items.select_for_update())
        if len(item_ids) != len(set(item_ids)) or {item.pk for item in items} != set(
            item_ids
        ):
            raise InvalidOrderError
        items_by_id = {item.pk: item for item in items}
        ordered_items = []
        for position, item_id in enumerate(item_ids):
            item = items_by_id[item_id]
            item.position = position
            ordered_items.append(item)
        ShoppingItem.objects.bulk_update(ordered_items, ["position"])
        return ordered_items


def move_bought_to_fridge(shopping_list, user):
    """Add the bought items to the fridge and take them off the list.

    All of them or none. Returns what was added (``AddedItem`` entries of
    the stock service). Raises ``NothingBoughtError`` when no item is
    ticked off, and the stock service's ``CategoryRequiredError`` when a
    product has no category and the catalog has no «Інше».
    """
    with transaction.atomic():
        locked_list = lock_open_list(shopping_list)
        bought_items = list(locked_list.items.filter(is_bought=True))
        if not bought_items:
            raise NothingBoughtError
        lines = [
            {
                "name": item.name,
                "quantity": item.quantity,
                "unit": item.unit,
                "catalog_product": item.catalog_product,
            }
            for item in bought_items
        ]
        added = add_items(locked_list.fridge, user, lines, reason=StockReason.SHOPPING)
        ShoppingItem.objects.filter(pk__in=[item.pk for item in bought_items]).delete()
        return added


def _lock_item(item):
    try:
        return ShoppingItem.objects.select_for_update().get(pk=item.pk)
    except ShoppingItem.DoesNotExist as error:
        raise ShoppingItemNotFoundError from error
