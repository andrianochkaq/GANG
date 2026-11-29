from datetime import timedelta
from decimal import Decimal

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from apps.fridges.models import MembershipStatus
from apps.fridges.services import create_fridge
from apps.products.models import StockMovement, StockReason
from apps.products.tests.factories import (
    add_member,
    make_category,
    make_item,
    make_user,
)

pytestmark = pytest.mark.django_db


def activity_url(fridge):
    return f"/api/fridges/{fridge.pk}/activity/"


def items_url(fridge):
    return f"/api/fridges/{fridge.pk}/items/"


def item_url(fridge, item):
    return f"{items_url(fridge)}{item.pk}/"


def client_for(user):
    api_client = APIClient()
    api_client.force_authenticate(user=user)
    return api_client


def read_activity(user, fridge):
    response = client_for(user).get(activity_url(fridge))
    assert response.status_code == 200
    return response.json()["activity"]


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
def dairy():
    return make_category("dairy", "Молочне")


@pytest.fixture
def milk(fridge, owner, dairy):
    return make_item(fridge, dairy, "Молоко", "500", "ml", added_by=owner)


def record_movement(fridge, user, minutes_ago=0, **fields):
    values = {
        "fridge": fridge,
        "item_name": "Молоко",
        "unit": "ml",
        "delta": Decimal("-10"),
        "quantity_after": Decimal("90"),
        "reason": StockReason.MANUAL,
        "user": user,
        "at": timezone.now() - timedelta(minutes=minutes_ago),
    }
    values.update(fields)
    return StockMovement.objects.create(**values)


# --- the activity endpoint ---


def test_after_a_member_deletes_milk_the_activity_shows_the_deletion_by_them(
    fridge, owner, member, milk
):
    response = client_for(member).delete(item_url(fridge, milk))
    assert response.status_code == 204

    activity = read_activity(owner, fridge)

    assert len(activity) == 1
    deletion = activity[0]
    assert deletion["item_name"] == "Молоко"
    assert deletion["kind"] == "removed"
    assert deletion["user"] == str(member.pk)
    assert deletion["user_name"] == "olga"
    assert Decimal(deletion["delta"]) == Decimal("-500")
    assert Decimal(deletion["quantity_after"]) == Decimal("0")
    assert deletion["unit"] == "ml"
    assert deletion["reason"] == "manual"
    assert deletion["item"] is None
    assert deletion["at"] is not None


def test_the_activity_shows_the_changes_of_every_member(fridge, owner, member, milk):
    client_for(member).patch(item_url(fridge, milk), {"quantity": "800"}, format="json")
    client_for(owner).post(
        f"{item_url(fridge, milk)}consume/",
        {"amount": "100", "reason": "recipe"},
        format="json",
    )

    activity = read_activity(member, fridge)

    assert [(entry["user_name"], entry["reason"]) for entry in activity] == [
        ("anna", "recipe"),
        ("olga", "manual"),
    ]
    assert activity[0]["item"] == str(milk.pk)


def test_every_kind_of_change_is_named(fridge, owner, dairy):
    api_client = client_for(owner)
    created = api_client.post(
        items_url(fridge),
        {"name": "Молоко", "quantity": "500", "unit": "ml", "category": "dairy"},
        format="json",
    )
    milk_url = f"{items_url(fridge)}{created.json()['id']}/"
    api_client.patch(milk_url, {"quantity": "800"}, format="json")
    api_client.post(f"{milk_url}consume/", {"amount": "100"}, format="json")
    api_client.delete(milk_url)

    activity = read_activity(owner, fridge)

    assert [entry["kind"] for entry in activity] == [
        "removed",
        "decreased",
        "increased",
        "added",
    ]


def test_the_newest_change_comes_first(fridge, owner):
    record_movement(fridge, owner, minutes_ago=30, item_name="Старе")
    record_movement(fridge, owner, minutes_ago=5, item_name="Нове")
    record_movement(fridge, owner, minutes_ago=15, item_name="Середнє")

    activity = read_activity(owner, fridge)

    assert [entry["item_name"] for entry in activity] == ["Нове", "Середнє", "Старе"]


def test_the_activity_has_the_last_50_changes_only(fridge, owner):
    for minutes_ago in range(55):
        name = f"№{minutes_ago}"
        record_movement(fridge, owner, minutes_ago=minutes_ago, item_name=name)

    activity = read_activity(owner, fridge)

    assert len(activity) == 50
    assert activity[0]["item_name"] == "№0"
    assert activity[-1]["item_name"] == "№49"


def test_an_empty_fridge_has_no_activity(fridge, owner):
    assert read_activity(owner, fridge) == []


def test_the_activity_shows_only_this_fridge(fridge, owner):
    other_fridge = create_fridge(owner, "Квартира")
    record_movement(other_fridge, owner, item_name="Чуже")
    record_movement(fridge, owner, item_name="Своє")

    activity = read_activity(owner, fridge)

    assert [entry["item_name"] for entry in activity] == ["Своє"]


def test_the_activity_survives_a_user_who_is_gone(fridge, owner):
    record_movement(fridge, None, item_name="Молоко")

    activity = read_activity(owner, fridge)

    assert activity[0]["user"] is None
    assert activity[0]["user_name"] == ""


def test_a_user_without_a_name_is_shown_by_nickname_and_with_a_name_by_name(
    fridge, owner, member
):
    member.name = "Ольга"
    member.save(update_fields=["name"])
    record_movement(fridge, member, minutes_ago=1)
    record_movement(fridge, owner, minutes_ago=2)

    activity = read_activity(owner, fridge)

    assert [entry["user_name"] for entry in activity] == ["Ольга", "anna"]


def test_the_activity_is_open_to_active_members_only(fridge, owner, member):
    stranger = make_user("petro")
    applicant = make_user("ivan")
    add_member(fridge, applicant, status=MembershipStatus.PENDING)

    allowed = [client_for(owner).get(activity_url(fridge)).status_code]
    allowed.append(client_for(member).get(activity_url(fridge)).status_code)
    denied = [
        client_for(stranger).get(activity_url(fridge)).status_code,
        client_for(applicant).get(activity_url(fridge)).status_code,
    ]

    assert allowed == [200, 200]
    assert denied == [404, 404]


def test_the_activity_needs_signing_in(fridge):
    response = APIClient().get(activity_url(fridge))

    assert response.status_code in (401, 403)


# --- who added and who last changed an item ---


def test_an_item_says_who_added_it(fridge, owner, milk):
    item = client_for(owner).get(item_url(fridge, milk)).json()

    assert item["added_by"] == str(owner.pk)
    assert item["added_by_name"] == "anna"


def test_an_item_added_by_nobody_has_no_name(fridge, owner, dairy):
    stray = make_item(fridge, dairy, "Сіль", "100", "g")

    item = client_for(owner).get(item_url(fridge, stray)).json()

    assert item["added_by"] is None
    assert item["added_by_name"] == ""


def test_an_item_says_who_last_changed_it_from_the_history(fridge, owner, member, milk):
    client_for(member).patch(item_url(fridge, milk), {"quantity": "800"}, format="json")

    item = client_for(owner).get(item_url(fridge, milk)).json()

    assert item["added_by"] == str(owner.pk)
    assert item["last_changed_by"] == str(member.pk)
    assert item["last_changed_by_name"] == "olga"
    assert item["last_changed_at"] is not None


def test_the_last_change_is_the_latest_one(fridge, owner, member, milk):
    client_for(member).patch(item_url(fridge, milk), {"quantity": "800"}, format="json")
    client_for(owner).post(
        f"{item_url(fridge, milk)}consume/", {"amount": "100"}, format="json"
    )

    item = client_for(member).get(item_url(fridge, milk)).json()

    assert item["last_changed_by"] == str(owner.pk)
    assert item["last_changed_by_name"] == "anna"


def test_an_item_with_no_history_has_no_last_change(fridge, owner, milk):
    item = client_for(owner).get(item_url(fridge, milk)).json()

    assert item["last_changed_by"] is None
    assert item["last_changed_by_name"] == ""
    assert item["last_changed_at"] is None


def test_a_new_item_was_last_changed_by_whoever_added_it(fridge, member, dairy):
    response = client_for(member).post(
        items_url(fridge),
        {"name": "Сир", "quantity": "200", "unit": "g", "category": "dairy"},
        format="json",
    )

    item = response.json()
    assert response.status_code == 201
    assert item["added_by"] == str(member.pk)
    assert item["last_changed_by"] == str(member.pk)
    assert item["last_changed_by_name"] == "olga"


def test_a_changed_item_in_the_response_shows_the_change(fridge, member, milk):
    response = client_for(member).patch(
        item_url(fridge, milk), {"quantity": "300"}, format="json"
    )

    assert response.json()["last_changed_by"] == str(member.pk)


def test_every_item_in_the_list_has_its_own_last_change(
    fridge, owner, member, dairy, milk
):
    cheese = make_item(fridge, dairy, "Сир", "200", "g", added_by=owner)
    client_for(member).patch(item_url(fridge, milk), {"quantity": "800"}, format="json")
    client_for(owner).patch(item_url(fridge, cheese), {"quantity": "50"}, format="json")

    response = client_for(owner).get(items_url(fridge))

    items = response.json()["results"]
    last_changers = {item["name"]: item["last_changed_by_name"] for item in items}
    assert last_changers == {"Молоко": "olga", "Сир": "anna"}


def count_list_queries(api_client, fridge):
    with CaptureQueriesContext(connection) as queries:
        response = api_client.get(items_url(fridge))
    assert response.status_code == 200
    return len(queries), len(response.json()["results"])


def test_the_list_does_not_ask_the_history_once_per_item(fridge, owner, dairy):
    api_client = client_for(owner)
    first = make_item(fridge, dairy, "Продукт 0", "100", "g", added_by=owner)
    record_movement(fridge, owner, item=first, item_name=first.name)
    api_client.get(items_url(fridge))
    queries_for_one, count_for_one = count_list_queries(api_client, fridge)
    for index in range(1, 5):
        item = make_item(fridge, dairy, f"Продукт {index}", "100", "g", added_by=owner)
        record_movement(fridge, owner, item=item, item_name=item.name)

    queries_for_five, count_for_five = count_list_queries(api_client, fridge)

    assert (count_for_one, count_for_five) == (1, 5)
    assert queries_for_five == queries_for_one
