import pytest

from apps.accounts.models import User
from apps.accounts.services.merge import merge_accounts
from apps.fridges.models import Fridge
from apps.shopping.models import ShoppingItem, ShoppingList

pytestmark = pytest.mark.django_db


def test_the_lists_and_bought_items_of_the_source_go_to_the_target():
    target = User.objects.create_user("target", phone="+380501234567")
    source = User.objects.create_user("source", telegram_id=123456789)
    shopping_list = ShoppingList.objects.create(
        fridge=Fridge.objects.get(owner=source),
        name="На вихідні",
        created_by=source,
    )
    item = ShoppingItem.objects.create(
        shopping_list=shopping_list,
        name="Хліб",
        quantity=1,
        unit="pcs",
        is_bought=True,
        bought_by=source,
    )

    merge_accounts(target, source)

    shopping_list.refresh_from_db()
    item.refresh_from_db()
    assert shopping_list.created_by == target
    assert item.bought_by == target
