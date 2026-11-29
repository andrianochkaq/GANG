import pytest

from apps.accounts.models import User
from apps.accounts.services.merge import merge_accounts
from apps.fridges.models import Fridge
from apps.products.models import StockMovement, StockReason

pytestmark = pytest.mark.django_db


def test_the_stock_history_of_the_source_is_credited_to_the_target():
    target = User.objects.create_user("target", phone="+380501234567")
    source = User.objects.create_user("source", telegram_id=123456789)
    fridge = Fridge.objects.get(owner=source)
    movement = StockMovement.objects.create(
        fridge=fridge,
        item_name="Молоко",
        unit="l",
        delta=1,
        quantity_after=1,
        reason=StockReason.MANUAL,
        user=source,
    )

    merge_accounts(target, source)

    movement.refresh_from_db()
    assert movement.user == target
    assert StockMovement.objects.filter(pk=movement.pk).exists()
