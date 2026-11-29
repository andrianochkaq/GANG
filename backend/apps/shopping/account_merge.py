"""Moves the shopping history of a merged account to the account that stays."""

from .models import ShoppingItem, ShoppingList


def merge_shopping_data(target, source):
    """Credit the lists and the bought items of ``source`` to ``target``."""
    ShoppingList.objects.filter(created_by=source).update(created_by=target)
    ShoppingItem.objects.filter(bought_by=source).update(bought_by=target)
