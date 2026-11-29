"""Moves the receipts of a merged account to the account that stays."""

from .models import Receipt


def merge_receipt_data(target, source):
    """Credit the receipts uploaded by ``source`` to ``target``."""
    Receipt.objects.filter(uploaded_by=source).update(uploaded_by=target)
