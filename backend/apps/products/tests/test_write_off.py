from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone

from apps.fridges.services import create_fridge
from apps.products.models import FridgeItem, StockMovement, StockReason, WriteOff
from apps.products.services.stock import (
    ItemNotFoundError,
    QuantityBelowZeroError,
    WriteOffAlreadyUndoneError,
    WriteOffExpiredError,
    WriteOffLineError,
    undo_write_off,
    write_off,
)
from apps.products.services.units import UnitConversionError
from apps.products.tests.factories import (
    make_catalog_product,
    make_category,
    make_item,
    make_user,
)

pytestmark = pytest.mark.django_db


@pytest.fixture
def user():
    return make_user("anna")


@pytest.fixture
def fridge(user):
    return create_fridge(user, "Дача")


@pytest.fixture
def dairy():
    return make_category("dairy", "Молочне")


@pytest.fixture
def milk(fridge, dairy):
    return make_item(fridge, dairy, "Молоко", "500", "ml")


@pytest.fixture
def flour(fridge, dairy):
    return make_item(fridge, dairy, "Борошно", "1000", "g")


def build_line(item, amount, unit=None):
    line = {"item": item.pk, "amount": Decimal(amount)}
    if unit is not None:
        line["unit"] = unit
    return line


def age_write_off(record, seconds):
    created_at = timezone.now() - timedelta(seconds=seconds)
    WriteOff.objects.filter(pk=record.pk).update(created_at=created_at)


def test_write_off_takes_every_line_out_in_one_request(user, fridge, milk, flour):
    record = write_off(
        fridge,
        user,
        [build_line(milk, "200"), build_line(flour, "0.25", "kg")],
        StockReason.RECIPE,
    )

    milk.refresh_from_db()
    flour.refresh_from_db()
    assert milk.quantity == Decimal("300")
    assert flour.quantity == Decimal("750")
    assert record.reason == StockReason.RECIPE
    assert [line.quantity_removed for line in record.lines.all()] == [
        Decimal("200"),
        Decimal("250"),
    ]
    movements = StockMovement.objects.filter(reason=StockReason.RECIPE)
    assert movements.count() == 2


def test_write_off_removes_an_item_that_is_used_up(user, fridge, milk):
    record = write_off(fridge, user, [build_line(milk, "500")], StockReason.MANUAL)

    assert not FridgeItem.objects.filter(pk=milk.pk).exists()
    assert record.lines.get().is_item_removed is True


def test_write_off_with_one_invalid_line_changes_nothing(user, fridge, milk, flour):
    lines = [build_line(milk, "200"), build_line(flour, "5000")]

    with pytest.raises(WriteOffLineError) as caught:
        write_off(fridge, user, lines, StockReason.RECIPE)

    assert caught.value.position == 1
    assert isinstance(caught.value.cause, QuantityBelowZeroError)
    milk.refresh_from_db()
    flour.refresh_from_db()
    assert milk.quantity == Decimal("500")
    assert flour.quantity == Decimal("1000")
    assert WriteOff.objects.count() == 0
    assert StockMovement.objects.count() == 0


def test_write_off_with_an_unknown_item_changes_nothing(user, fridge, milk):
    other_fridge = create_fridge(make_user("olga"), "Квартира")
    foreign_item = make_item(other_fridge, milk.category, "Сир", "100", "g")

    with pytest.raises(WriteOffLineError) as caught:
        write_off(
            fridge,
            user,
            [build_line(milk, "100"), build_line(foreign_item, "10")],
            StockReason.MANUAL,
        )

    assert caught.value.position == 1
    assert isinstance(caught.value.cause, ItemNotFoundError)
    milk.refresh_from_db()
    assert milk.quantity == Decimal("500")


def test_write_off_with_unconvertible_unit_changes_nothing(user, fridge, milk):
    with pytest.raises(WriteOffLineError) as caught:
        write_off(fridge, user, [build_line(milk, "1", "pcs")], StockReason.MANUAL)

    assert isinstance(caught.value.cause, UnitConversionError)
    milk.refresh_from_db()
    assert milk.quantity == Decimal("500")


def test_write_off_converts_pieces_with_the_catalog_weight(user, fridge, dairy):
    egg = make_catalog_product(dairy, "Яйце", "pcs", grams_per_piece=60)
    eggs = make_item(fridge, dairy, "Яйця", "10", "pcs", catalog_product=egg)
    record = write_off(
        fridge, user, [build_line(eggs, "120", "g")], StockReason.CALORIES
    )

    eggs.refresh_from_db()
    assert eggs.quantity == Decimal("8")
    assert record.lines.get().quantity_removed == Decimal("2")


def test_write_off_takes_the_same_item_from_two_lines(user, fridge, milk):
    record = write_off(
        fridge,
        user,
        [build_line(milk, "200"), build_line(milk, "300")],
        StockReason.MANUAL,
    )

    assert not FridgeItem.objects.filter(pk=milk.pk).exists()
    assert [line.is_item_removed for line in record.lines.all()] == [False, True]


def test_undo_restores_every_item(user, fridge, milk, flour):
    record = write_off(
        fridge,
        user,
        [build_line(milk, "500"), build_line(flour, "200")],
        StockReason.RECIPE,
    )

    items = undo_write_off(record, user)

    milk_again = FridgeItem.objects.get(pk=milk.pk)
    flour.refresh_from_db()
    assert milk_again.quantity == Decimal("500")
    assert milk_again.name == "Молоко"
    assert flour.quantity == Decimal("1000")
    assert {item.pk for item in items} == {milk.pk, flour.pk}
    record.refresh_from_db()
    assert record.undone_at is not None


def test_undo_brings_back_an_item_with_its_old_details(user, fridge, dairy):
    expiry_date = timezone.localdate() + timedelta(days=5)
    cheese = make_item(
        fridge, dairy, "Сир", "300", "g", expires_at=expiry_date, added_by=user
    )
    record = write_off(fridge, user, [build_line(cheese, "300")], StockReason.MANUAL)

    undo_write_off(record, user)

    restored = FridgeItem.objects.get(pk=cheese.pk)
    assert restored.expires_at == expiry_date
    assert restored.category == dairy
    assert restored.added_by == user
    assert restored.created_at == cheese.created_at


def test_undo_of_two_lines_on_one_item_restores_the_whole_amount(user, fridge, milk):
    record = write_off(
        fridge,
        user,
        [build_line(milk, "200"), build_line(milk, "300")],
        StockReason.MANUAL,
    )

    items = undo_write_off(record, user)

    assert FridgeItem.objects.get(pk=milk.pk).quantity == Decimal("500")
    assert len(items) == 1


def test_undo_writes_a_movement_for_every_line(user, fridge, milk, flour):
    record = write_off(
        fridge,
        user,
        [build_line(milk, "100"), build_line(flour, "100")],
        StockReason.RECIPE,
    )

    undo_write_off(record, user)

    restored = StockMovement.objects.filter(delta__gt=0)
    assert restored.count() == 2


def test_undo_is_refused_after_ten_seconds(user, fridge, milk):
    record = write_off(fridge, user, [build_line(milk, "200")], StockReason.MANUAL)
    age_write_off(record, 11)

    with pytest.raises(WriteOffExpiredError):
        undo_write_off(record, user)

    milk.refresh_from_db()
    assert milk.quantity == Decimal("300")


def test_undo_is_allowed_just_inside_ten_seconds(user, fridge, milk):
    record = write_off(fridge, user, [build_line(milk, "200")], StockReason.MANUAL)
    age_write_off(record, 8)

    undo_write_off(record, user)

    milk.refresh_from_db()
    assert milk.quantity == Decimal("500")


def test_undo_twice_is_refused(user, fridge, milk):
    record = write_off(fridge, user, [build_line(milk, "200")], StockReason.MANUAL)
    undo_write_off(record, user)

    with pytest.raises(WriteOffAlreadyUndoneError):
        undo_write_off(record, user)

    milk.refresh_from_db()
    assert milk.quantity == Decimal("500")
