from decimal import Decimal

import pytest

from apps.fridges.services import create_fridge
from apps.products.models import FridgeItem, StockMovement, StockReason
from apps.products.tests.factories import (
    make_catalog_product,
    make_category,
    make_item,
    make_user,
)
from apps.shopping.models import ShoppingItem
from apps.shopping.services.items import (
    InvalidOrderError,
    NothingBoughtError,
    add_shopping_item,
    delete_shopping_item,
    move_bought_to_fridge,
    reorder_shopping_items,
    update_shopping_item,
)
from apps.shopping.services.lists import (
    START_COPY,
    START_USE_FIRST,
    ListArchivedError,
    SourceListNotFoundError,
    annotate_list_summary,
    create_list,
    update_list,
)

pytestmark = pytest.mark.django_db


@pytest.fixture
def owner():
    return make_user("anna")


@pytest.fixture
def fridge(owner):
    return create_fridge(owner, "Дача")


@pytest.fixture
def dairy():
    return make_category("dairy", "Молочне")


@pytest.fixture
def shopping_list(fridge, owner):
    return create_list(fridge, owner, "Субота")


def add_line(shopping_list, name="Хліб", quantity="1", unit="pcs", **extra):
    return add_shopping_item(
        shopping_list, name=name, quantity=Decimal(quantity), unit=unit, **extra
    )


# --- lists ---


def test_create_list_starts_empty(shopping_list, owner):
    assert shopping_list.name == "Субота"
    assert shopping_list.created_by == owner
    assert shopping_list.items.count() == 0


def test_create_list_from_use_first_takes_the_fridge_items(fridge, owner, dairy):
    make_item(fridge, dairy, name="Молоко", quantity="500", unit="ml")

    shopping_list = create_list(fridge, owner, "Купити", start=START_USE_FIRST)

    item = shopping_list.items.get()
    assert (item.name, item.quantity, item.unit) == ("Молоко", Decimal("500"), "ml")
    assert item.is_bought is False


def test_create_list_copy_starts_with_nothing_bought(fridge, owner, shopping_list):
    bread = add_line(shopping_list, name="Хліб")
    update_shopping_item(bread, owner, is_bought=True)
    add_line(shopping_list, name="Сир")

    copied = create_list(
        fridge, owner, "Ще раз", start=START_COPY, copy_from=shopping_list.pk
    )

    assert [item.name for item in copied.items.all()] == ["Хліб", "Сир"]
    assert not copied.items.filter(is_bought=True).exists()
    assert shopping_list.items.filter(is_bought=True).count() == 1


def test_create_list_copy_of_another_fridge_is_refused(owner, shopping_list):
    other_fridge = create_fridge(owner, "Квартира")

    with pytest.raises(SourceListNotFoundError):
        create_list(
            other_fridge, owner, "Копія", start=START_COPY, copy_from=shopping_list.pk
        )


def test_update_list_renames_and_archives(shopping_list):
    updated = update_list(shopping_list, name="Неділя", is_archived=True)

    assert updated.name == "Неділя"
    assert updated.is_archived is True


def test_annotate_list_summary_counts_items(shopping_list, owner):
    bread = add_line(shopping_list, name="Хліб")
    add_line(shopping_list, name="Сир")
    update_shopping_item(bread, owner, is_bought=True)

    summary = annotate_list_summary(type(shopping_list).objects.all()).get()

    assert (summary.item_count, summary.bought_count) == (2, 1)


# --- items ---


def test_add_item_goes_to_the_end(shopping_list):
    first = add_line(shopping_list, name="Хліб")
    second = add_line(shopping_list, name="Сир")

    assert second.position == first.position + 1


def test_add_item_to_an_archived_list_is_refused(shopping_list):
    update_list(shopping_list, is_archived=True)

    with pytest.raises(ListArchivedError):
        add_line(shopping_list)


def test_ticking_an_item_records_who_bought_it(shopping_list, owner):
    bread = add_line(shopping_list)

    ticked = update_shopping_item(bread, owner, is_bought=True)
    unticked = update_shopping_item(bread, owner, is_bought=False)

    assert ticked.bought_by == owner
    assert unticked.bought_by is None


def test_update_item_changes_quantity(shopping_list, owner):
    bread = add_line(shopping_list)

    updated = update_shopping_item(bread, owner, quantity=Decimal("3"))

    assert updated.quantity == Decimal("3")


def test_delete_item_removes_it(shopping_list):
    bread = add_line(shopping_list)

    delete_shopping_item(bread)

    assert not ShoppingItem.objects.filter(pk=bread.pk).exists()


def test_reorder_sets_the_new_order(shopping_list):
    first = add_line(shopping_list, name="Хліб")
    second = add_line(shopping_list, name="Сир")

    reorder_shopping_items(shopping_list, [second.pk, first.pk])

    assert [item.name for item in shopping_list.items.all()] == ["Сир", "Хліб"]


def test_reorder_needs_every_item_once(shopping_list):
    first = add_line(shopping_list, name="Хліб")
    add_line(shopping_list, name="Сир")

    with pytest.raises(InvalidOrderError):
        reorder_shopping_items(shopping_list, [first.pk])
    with pytest.raises(InvalidOrderError):
        reorder_shopping_items(shopping_list, [first.pk, first.pk])


# --- moving to the fridge ---


def test_move_bought_creates_fridge_items_and_history(
    fridge, owner, shopping_list, dairy
):
    milk_product = make_catalog_product(dairy)
    milk = add_line(
        shopping_list,
        name="Молоко",
        quantity="1000",
        unit="ml",
        catalog_product=milk_product,
    )
    add_line(shopping_list, name="Сир")
    update_shopping_item(milk, owner, is_bought=True)

    added = move_bought_to_fridge(shopping_list, owner)

    assert [entry.item.name for entry in added] == ["Молоко"]
    fridge_item = FridgeItem.objects.get(fridge=fridge)
    assert (fridge_item.quantity, fridge_item.unit) == (Decimal("1000"), "ml")
    movement = StockMovement.objects.get(fridge=fridge)
    assert movement.reason == StockReason.SHOPPING
    assert movement.user == owner
    assert [item.name for item in shopping_list.items.all()] == ["Сир"]


def test_move_bought_raises_the_quantity_of_an_item_already_there(
    fridge, owner, shopping_list, dairy
):
    milk_product = make_catalog_product(dairy)
    make_item(
        fridge,
        dairy,
        name="Молоко",
        quantity="500",
        unit="ml",
        catalog_product=milk_product,
    )
    milk = add_line(
        shopping_list,
        name="Молоко",
        quantity="1000",
        unit="ml",
        catalog_product=milk_product,
    )
    update_shopping_item(milk, owner, is_bought=True)

    move_bought_to_fridge(shopping_list, owner)

    assert FridgeItem.objects.get(fridge=fridge).quantity == Decimal("1500")


def test_move_bought_without_bought_items_is_refused(owner, shopping_list):
    add_line(shopping_list)

    with pytest.raises(NothingBoughtError):
        move_bought_to_fridge(shopping_list, owner)


def test_move_bought_from_an_archived_list_is_refused(owner, shopping_list):
    update_list(shopping_list, is_archived=True)

    with pytest.raises(ListArchivedError):
        move_bought_to_fridge(shopping_list, owner)
