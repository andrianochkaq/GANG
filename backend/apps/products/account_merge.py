"""Moves the stock history of a merged account to the account that stays."""

from .models import FridgeItem, StockMovement, WriteOff, WriteOffLine


def merge_product_data(target, source):
    """Credit the items, stock movements and write-offs of ``source`` to ``target``."""
    FridgeItem.objects.filter(added_by=source).update(added_by=target)
    StockMovement.objects.filter(user=source).update(user=target)
    WriteOff.objects.filter(user=source).update(user=target)
    WriteOffLine.objects.filter(added_by=source).update(added_by=target)
