import uuid
from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from apps.fridges.services import create_fridge
from apps.products.models import FridgeItem, StockMovement, StockReason
from apps.products.tests.factories import (
    add_member,
    make_catalog_product,
    make_category,
    make_item,
    make_user,
)
from apps.shopping.models import ShoppingItem, ShoppingList

pytestmark = pytest.mark.django_db


def lists_url(fridge):
    return f"/api/fridges/{fridge.pk}/shopping-lists/"


def list_url(fridge, shopping_list):
    return f"{lists_url(fridge)}{shopping_list.pk}/"


def items_url(fridge, shopping_list):
    return f"{list_url(fridge, shopping_list)}items/"


def item_url(fridge, shopping_list, item):
    return f"{items_url(fridge, shopping_list)}{item.pk}/"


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
def member(fridge):
    member = make_user("olga")
    add_member(fridge, member)
    return member


@pytest.fixture
def stranger():
    return make_user("petro")


@pytest.fixture
def shopping_list(fridge, owner):
    return ShoppingList.objects.create(fridge=fridge, name="Субота", created_by=owner)


@pytest.fixture
def bread(shopping_list):
    return ShoppingItem.objects.create(
        shopping_list=shopping_list,
        name="Хліб",
        quantity=Decimal("1"),
        unit="pcs",
        position=0,
    )


@pytest.fixture
def other():
    return make_category("other", "Інше")


# --- who can reach the lists ---


def test_lists_require_a_login(fridge):
    assert APIClient().get(lists_url(fridge)).status_code == 401


def test_a_stranger_gets_404_everywhere(fridge, stranger, shopping_list, bread):
    api_client = client_for(stranger)

    responses = [
        api_client.get(lists_url(fridge)),
        api_client.post(lists_url(fridge), {"name": "Нова"}, format="json"),
        api_client.get(list_url(fridge, shopping_list)),
        api_client.patch(list_url(fridge, shopping_list), {}, format="json"),
        api_client.post(f"{list_url(fridge, shopping_list)}move-bought/"),
        api_client.post(items_url(fridge, shopping_list), {}, format="json"),
        api_client.patch(item_url(fridge, shopping_list, bread), {}, format="json"),
        api_client.delete(item_url(fridge, shopping_list, bread)),
        api_client.post(
            f"{items_url(fridge, shopping_list)}reorder/", {}, format="json"
        ),
    ]

    assert [response.status_code for response in responses] == [404] * len(responses)


def test_a_pending_member_gets_404(fridge, shopping_list):
    pending = make_user("ivan")
    add_member(fridge, pending, status="pending")

    assert client_for(pending).get(lists_url(fridge)).status_code == 404


def test_all_members_see_the_same_lists(fridge, owner, member, shopping_list, bread):
    owner_data = client_for(owner).get(lists_url(fridge)).json()
    member_data = client_for(member).get(lists_url(fridge)).json()
    member_detail = client_for(member).get(list_url(fridge, shopping_list)).json()

    assert owner_data == member_data
    assert [entry["name"] for entry in member_data] == ["Субота"]
    assert member_data[0]["item_count"] == 1
    assert [item["name"] for item in member_detail["items"]] == ["Хліб"]


def test_a_list_of_another_fridge_is_not_found(owner, shopping_list):
    other_fridge = create_fridge(owner, "Квартира")

    response = client_for(owner).get(list_url(other_fridge, shopping_list))

    assert response.status_code == 404


# --- lists ---


def test_create_an_empty_list(fridge, member):
    response = client_for(member).post(
        lists_url(fridge), {"name": "Свято"}, format="json"
    )

    assert response.status_code == 201
    assert response.json()["name"] == "Свято"
    assert response.json()["items"] == []
    assert ShoppingList.objects.get(pk=response.json()["id"]).created_by == member


def test_create_a_list_needs_a_name(fridge, owner):
    response = client_for(owner).post(lists_url(fridge), {}, format="json")

    assert response.status_code == 400
    assert response.json()["code"] == "validation_error"


def test_create_a_list_from_use_first(fridge, owner):
    dairy = make_category("dairy", "Молочне")
    make_item(fridge, dairy, name="Молоко", quantity="500", unit="ml")

    response = client_for(owner).post(
        lists_url(fridge), {"name": "Купити", "start": "use_first"}, format="json"
    )

    assert response.status_code == 201
    assert [item["name"] for item in response.json()["items"]] == ["Молоко"]


def test_create_a_copy_of_a_list(fridge, owner, shopping_list, bread):
    response = client_for(owner).post(
        lists_url(fridge),
        {"name": "Копія", "start": "copy", "copy_from": str(shopping_list.pk)},
        format="json",
    )

    assert response.status_code == 201
    assert [item["name"] for item in response.json()["items"]] == ["Хліб"]


def test_copy_needs_a_source_list(fridge, owner):
    response = client_for(owner).post(
        lists_url(fridge), {"name": "Копія", "start": "copy"}, format="json"
    )

    assert response.status_code == 400
    assert "copy_from" in response.json()["fields"]


def test_copy_of_a_missing_list_is_refused(fridge, owner):
    response = client_for(owner).post(
        lists_url(fridge),
        {"name": "Копія", "start": "copy", "copy_from": str(uuid.uuid4())},
        format="json",
    )

    assert response.status_code == 400
    assert response.json()["code"] == "source_list_not_found"


def test_rename_and_archive_a_list(fridge, member, shopping_list):
    api_client = client_for(member)

    renamed = api_client.patch(
        list_url(fridge, shopping_list), {"name": "Неділя"}, format="json"
    )
    archived = api_client.patch(
        list_url(fridge, shopping_list), {"is_archived": True}, format="json"
    )

    assert renamed.json()["name"] == "Неділя"
    assert archived.json()["is_archived"] is True
    assert archived.json()["name"] == "Неділя"


# --- items ---


def test_add_an_item(fridge, member, shopping_list):
    response = client_for(member).post(
        items_url(fridge, shopping_list),
        {"name": "Сир", "quantity": "200", "unit": "g"},
        format="json",
    )

    assert response.status_code == 201
    assert response.json()["name"] == "Сир"
    assert Decimal(response.json()["quantity"]) == Decimal("200")


def test_add_an_item_from_the_catalog(fridge, owner, shopping_list):
    milk = make_catalog_product(make_category("dairy", "Молочне"))

    response = client_for(owner).post(
        items_url(fridge, shopping_list),
        {"catalog_product": str(milk.pk)},
        format="json",
    )

    assert response.status_code == 201
    assert response.json()["name"] == milk.name
    assert response.json()["unit"] == "ml"
    assert Decimal(response.json()["quantity"]) == Decimal("1")


def test_add_an_item_needs_a_name_and_a_unit(fridge, owner, shopping_list):
    response = client_for(owner).post(
        items_url(fridge, shopping_list), {}, format="json"
    )

    assert response.status_code == 400
    assert set(response.json()["fields"]) == {"name", "unit"}


def test_add_an_item_to_an_archived_list_gets_409(fridge, owner, shopping_list):
    shopping_list.is_archived = True
    shopping_list.save()

    response = client_for(owner).post(
        items_url(fridge, shopping_list),
        {"name": "Сир", "unit": "g"},
        format="json",
    )

    assert response.status_code == 409
    assert response.json()["code"] == "list_archived"


def test_tick_an_item_off(fridge, member, shopping_list, bread):
    response = client_for(member).patch(
        item_url(fridge, shopping_list, bread), {"is_bought": True}, format="json"
    )

    assert response.status_code == 200
    assert response.json()["is_bought"] is True
    assert response.json()["bought_by"] == str(member.pk)


def test_edit_an_item(fridge, owner, shopping_list, bread):
    response = client_for(owner).patch(
        item_url(fridge, shopping_list, bread),
        {"name": "Батон", "quantity": "2"},
        format="json",
    )

    assert response.status_code == 200
    assert response.json()["name"] == "Батон"
    assert Decimal(response.json()["quantity"]) == Decimal("2")


def test_edit_an_item_rejects_zero_quantity(fridge, owner, shopping_list, bread):
    response = client_for(owner).patch(
        item_url(fridge, shopping_list, bread), {"quantity": "0"}, format="json"
    )

    assert response.status_code == 400


def test_an_item_of_another_list_is_not_found(fridge, owner, shopping_list, bread):
    other_list = ShoppingList.objects.create(fridge=fridge, name="Інший")

    response = client_for(owner).patch(
        item_url(fridge, other_list, bread), {"is_bought": True}, format="json"
    )

    assert response.status_code == 404


def test_delete_an_item(fridge, owner, shopping_list, bread):
    response = client_for(owner).delete(item_url(fridge, shopping_list, bread))

    assert response.status_code == 204
    assert not ShoppingItem.objects.filter(pk=bread.pk).exists()


def test_reorder_items(fridge, owner, shopping_list, bread):
    cheese = ShoppingItem.objects.create(
        shopping_list=shopping_list,
        name="Сир",
        quantity=Decimal("1"),
        unit="pcs",
        position=1,
    )

    response = client_for(owner).post(
        f"{items_url(fridge, shopping_list)}reorder/",
        {"item_ids": [str(cheese.pk), str(bread.pk)]},
        format="json",
    )

    assert response.status_code == 200
    assert [item["name"] for item in response.json()["items"]] == ["Сир", "Хліб"]
    detail = client_for(owner).get(list_url(fridge, shopping_list)).json()
    assert [item["name"] for item in detail["items"]] == ["Сир", "Хліб"]


def test_reorder_with_a_missing_item_gets_400(fridge, owner, shopping_list, bread):
    response = client_for(owner).post(
        f"{items_url(fridge, shopping_list)}reorder/",
        {"item_ids": []},
        format="json",
    )

    assert response.status_code == 400
    assert response.json()["code"] == "invalid_order"


# --- moving to the fridge ---


def move_url(fridge, shopping_list):
    return f"{list_url(fridge, shopping_list)}move-bought/"


def test_move_bought_items_into_the_fridge(fridge, member, shopping_list, bread, other):
    api_client = client_for(member)
    api_client.patch(
        item_url(fridge, shopping_list, bread), {"is_bought": True}, format="json"
    )

    response = api_client.post(move_url(fridge, shopping_list))

    assert response.status_code == 200
    assert [item["name"] for item in response.json()["items"]] == ["Хліб"]
    assert FridgeItem.objects.filter(fridge=fridge, name="Хліб").exists()
    movement = StockMovement.objects.get(fridge=fridge)
    assert movement.reason == StockReason.SHOPPING
    assert movement.user == member
    assert not ShoppingItem.objects.filter(pk=bread.pk).exists()


def test_move_without_bought_items_gets_400(fridge, owner, shopping_list, bread):
    response = client_for(owner).post(move_url(fridge, shopping_list))

    assert response.status_code == 400
    assert response.json()["code"] == "nothing_bought"
    assert not FridgeItem.objects.filter(fridge=fridge).exists()


def test_move_without_a_default_category_gets_400_and_changes_nothing(
    fridge, owner, shopping_list, bread
):
    client_for(owner).patch(
        item_url(fridge, shopping_list, bread), {"is_bought": True}, format="json"
    )

    response = client_for(owner).post(move_url(fridge, shopping_list))

    assert response.status_code == 400
    assert response.json()["code"] == "category_required"
    assert ShoppingItem.objects.filter(pk=bread.pk).exists()
