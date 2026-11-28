"""Shopping list rules: create, rename, archive.

A new list can start empty, from the fridge's Use First items, or as a
copy of another list of the same fridge (the copy starts with nothing
bought). An archived list can still be read, but nothing on it changes.
"""

from django.db import transaction
from django.db.models import Count, Q

from apps.products.models import FridgeItem
from apps.products.services.use_first import list_use_first_items
from apps.shopping.models import ShoppingItem, ShoppingList

START_EMPTY = "empty"
START_USE_FIRST = "use_first"
START_COPY = "copy"
START_CHOICES = [START_EMPTY, START_USE_FIRST, START_COPY]


class SourceListNotFoundError(Exception):
    """The list to copy does not exist in this fridge."""


class ListArchivedError(Exception):
    """The list is archived, so it cannot change."""


def annotate_list_summary(shopping_lists):
    """Add ``item_count`` and ``bought_count`` to a queryset of lists."""
    return shopping_lists.annotate(
        item_count=Count("items"),
        bought_count=Count("items", filter=Q(items__is_bought=True)),
    )


def create_list(fridge, user, name, start=START_EMPTY, copy_from=None):
    """Make a list in the fridge; ``start`` says what it starts with."""
    with transaction.atomic():
        source_list = None
        if start == START_COPY:
            source_list = ShoppingList.objects.filter(
                fridge=fridge, pk=copy_from
            ).first()
            if source_list is None:
                raise SourceListNotFoundError
        shopping_list = ShoppingList.objects.create(
            fridge=fridge, name=name, created_by=user
        )
        if start == START_USE_FIRST:
            lines = _build_use_first_lines(fridge)
        elif start == START_COPY:
            lines = _build_copy_lines(source_list)
        else:
            lines = []
        ShoppingItem.objects.bulk_create(
            [
                ShoppingItem(shopping_list=shopping_list, position=position, **line)
                for position, line in enumerate(lines, start=1)
            ]
        )
        return shopping_list


def update_list(shopping_list, *, name=None, is_archived=None):
    """Rename a list and/or archive it (or bring it back)."""
    with transaction.atomic():
        locked_list = ShoppingList.objects.select_for_update().get(pk=shopping_list.pk)
        if name is not None:
            locked_list.name = name
        if is_archived is not None:
            locked_list.is_archived = is_archived
        locked_list.save(update_fields=["name", "is_archived"])
        return locked_list


def lock_open_list(shopping_list):
    """Lock a list for a change; an archived list raises an error.

    Call it inside a transaction.
    """
    locked_list = ShoppingList.objects.select_for_update().get(pk=shopping_list.pk)
    if locked_list.is_archived:
        raise ListArchivedError
    return locked_list


def _build_use_first_lines(fridge):
    items = FridgeItem.objects.filter(fridge=fridge)
    return [
        {
            "name": item.name,
            "catalog_product": item.catalog_product,
            "quantity": item.quantity,
            "unit": item.unit,
        }
        for item in list_use_first_items(items)
    ]


def _build_copy_lines(source_list):
    return [
        {
            "name": item.name,
            "catalog_product": item.catalog_product,
            "quantity": item.quantity,
            "unit": item.unit,
            "source_recipe_id": item.source_recipe_id,
        }
        for item in source_list.items.all()
    ]
