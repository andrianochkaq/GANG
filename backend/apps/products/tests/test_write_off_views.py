import uuid
from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.fridges.services import create_fridge
from apps.products.models import FridgeItem, StockReason, WriteOff
from apps.products.tests.factories import (
    add_member,
    make_category,
    make_item,
    make_user,
)

pytestmark = pytest.mark.django_db


def write_off_url(fridge):
    return f"/api/fridges/{fridge.pk}/write-off/"


def undo_url(fridge, write_off_id):
    return f"{write_off_url(fridge)}{write_off_id}/undo/"


def client_for(user):
    api_client = APIClient()
    api_client.force_authenticate(user=user)
    return api_client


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
def milk(fridge, dairy):
    return make_item(fridge, dairy, "Молоко", "500", "ml")


@pytest.fixture
def flour(fridge, dairy):
    return make_item(fridge, dairy, "Борошно", "1000", "g")


def post_write_off(user, fridge, lines, reason="recipe"):
    body = {"reason": reason, "items": lines}
    return client_for(user).post(write_off_url(fridge), body, format="json")


def test_write_off_takes_several_items_out(owner, fridge, milk, flour):
    response = post_write_off(
        owner,
        fridge,
        [
            {"item": str(milk.pk), "amount": "200"},
            {"item": str(flour.pk), "amount": "0.5", "unit": "kg"},
        ],
    )

    assert response.status_code == 201
    assert response.data["reason"] == "recipe"
    assert [line["quantity"] for line in response.data["lines"]] == [
        "200.000",
        "500.000",
    ]
    assert response.data["undo_until"] is not None
    milk.refresh_from_db()
    flour.refresh_from_db()
    assert milk.quantity == Decimal("300")
    assert flour.quantity == Decimal("500")


def test_write_off_names_the_line_that_is_wrong_and_changes_nothing(
    owner, fridge, milk, flour
):
    response = post_write_off(
        owner,
        fridge,
        [
            {"item": str(milk.pk), "amount": "200"},
            {"item": str(flour.pk), "amount": "5000"},
        ],
    )

    assert response.status_code == 400
    assert response.data["code"] == "quantity_negative"
    assert list(response.data["fields"]) == ["items.1"]
    milk.refresh_from_db()
    flour.refresh_from_db()
    assert milk.quantity == Decimal("500")
    assert flour.quantity == Decimal("1000")
    assert WriteOff.objects.count() == 0


def test_write_off_of_an_unknown_item_is_refused(owner, fridge, milk):
    response = post_write_off(
        owner, fridge, [{"item": str(uuid.uuid4()), "amount": "1"}]
    )

    assert response.status_code == 400
    assert response.data["code"] == "item_not_found"
    assert list(response.data["fields"]) == ["items.0"]


def test_write_off_with_a_unit_that_does_not_convert_is_refused(owner, fridge, milk):
    response = post_write_off(
        owner, fridge, [{"item": str(milk.pk), "amount": "1", "unit": "pcs"}]
    )

    assert response.status_code == 400
    assert response.data["code"] == "unit_not_convertible"
    assert list(response.data["fields"]) == ["items.0"]


def test_write_off_needs_a_known_reason_and_at_least_one_line(owner, fridge, milk):
    wrong_reason = post_write_off(
        owner, fridge, [{"item": str(milk.pk), "amount": "1"}], reason="receipt"
    )
    no_lines = post_write_off(owner, fridge, [])

    assert wrong_reason.status_code == 400
    assert "reason" in wrong_reason.data["fields"]
    assert no_lines.status_code == 400
    assert "items" in no_lines.data["fields"]


def test_write_off_names_the_field_of_a_bad_line(owner, fridge, milk):
    response = post_write_off(owner, fridge, [{"item": str(milk.pk), "amount": "0"}])

    assert response.status_code == 400
    assert "items.0.amount" in response.data["fields"]


def test_write_off_is_closed_to_people_outside_the_fridge(fridge, milk):
    stranger = make_user("petro")

    response = post_write_off(stranger, fridge, [{"item": str(milk.pk), "amount": "1"}])

    assert response.status_code == 404
    milk.refresh_from_db()
    assert milk.quantity == Decimal("500")


def test_write_off_needs_signing_in(fridge, milk):
    response = APIClient().post(write_off_url(fridge), {}, format="json")

    assert response.status_code in (401, 403)


def test_undo_restores_the_items(owner, fridge, milk, flour):
    created = post_write_off(
        owner,
        fridge,
        [
            {"item": str(milk.pk), "amount": "500"},
            {"item": str(flour.pk), "amount": "100"},
        ],
    )

    response = client_for(owner).post(undo_url(fridge, created.data["id"]))

    assert response.status_code == 200
    assert {item["id"] for item in response.data["items"]} == {
        str(milk.pk),
        str(flour.pk),
    }
    assert FridgeItem.objects.get(pk=milk.pk).quantity == Decimal("500")
    assert FridgeItem.objects.get(pk=flour.pk).quantity == Decimal("1000")


def test_undo_after_ten_seconds_is_refused(owner, fridge, milk):
    created = post_write_off(owner, fridge, [{"item": str(milk.pk), "amount": "200"}])
    WriteOff.objects.update(created_at=timezone.now() - timedelta(seconds=11))

    response = client_for(owner).post(undo_url(fridge, created.data["id"]))

    assert response.status_code == 400
    assert response.data["code"] == "write_off_undo_expired"
    milk.refresh_from_db()
    assert milk.quantity == Decimal("300")


def test_undo_twice_is_refused(owner, fridge, milk):
    created = post_write_off(owner, fridge, [{"item": str(milk.pk), "amount": "200"}])
    client_for(owner).post(undo_url(fridge, created.data["id"]))

    response = client_for(owner).post(undo_url(fridge, created.data["id"]))

    assert response.status_code == 400
    assert response.data["code"] == "write_off_already_undone"


def test_undo_is_only_for_the_person_who_wrote_off(owner, fridge, milk):
    member = make_user("olga")
    add_member(fridge, member)
    created = post_write_off(owner, fridge, [{"item": str(milk.pk), "amount": "200"}])

    response = client_for(member).post(undo_url(fridge, created.data["id"]))

    assert response.status_code == 404
    assert response.data["code"] == "write_off_not_found"
    milk.refresh_from_db()
    assert milk.quantity == Decimal("300")


def test_undo_of_an_unknown_write_off_is_not_found(owner, fridge):
    response = client_for(owner).post(undo_url(fridge, uuid.uuid4()))

    assert response.status_code == 404


def test_undo_does_not_reach_into_another_fridge(owner, fridge, milk):
    created = post_write_off(owner, fridge, [{"item": str(milk.pk), "amount": "200"}])
    other_fridge = create_fridge(owner, "Квартира")

    response = client_for(owner).post(undo_url(other_fridge, created.data["id"]))

    assert response.status_code == 404
    milk.refresh_from_db()
    assert milk.quantity == Decimal("300")


def test_member_can_write_off_with_every_allowed_reason(owner, fridge, milk):
    member = make_user("olga")
    add_member(fridge, member)

    for reason in (StockReason.RECIPE, StockReason.CALORIES, StockReason.MANUAL):
        response = post_write_off(
            member, fridge, [{"item": str(milk.pk), "amount": "10"}], reason=reason
        )
        assert response.status_code == 201
