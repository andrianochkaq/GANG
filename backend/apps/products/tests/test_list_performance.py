"""Query budgets and speed of the list endpoints (FC-903).

No list endpoint may make more than ``MAX_QUERIES_PER_REQUEST`` queries,
however many rows it shows, and the items of a fridge with 200 products
must answer in under 200 ms. The indexes that the lists rely on are
checked in the database that the tests run on.
"""

import time
from datetime import timedelta
from decimal import Decimal

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from apps.chef.models import ChefConversation
from apps.fridges.models import FridgeInvite, MembershipStatus
from apps.fridges.services import create_fridge
from apps.nutrition.models import FoodLog, FoodMeal
from apps.products.models import (
    FridgeItem,
    ProductUnit,
    StockMovement,
    StockReason,
)
from apps.products.tests.factories import add_member, make_category, make_user
from apps.recipes.models import Recipe
from apps.shopping.models import ShoppingItem, ShoppingList

pytestmark = pytest.mark.django_db

MAX_QUERIES_PER_REQUEST = 10
ITEM_COUNT = 200
MAX_ITEMS_QUERIES = 4
MAX_ITEMS_SECONDS = 0.2
TIMING_ATTEMPTS = 3
PAGE_SIZE = 20


def client_for(user):
    api_client = APIClient()
    api_client.force_authenticate(user=user)
    return api_client


def get_counting_queries(api_client, url, **params):
    """Return the response and the number of queries the request made."""
    with CaptureQueriesContext(connection) as captured:
        response = api_client.get(url, params)
    assert response.status_code == 200, response.content
    return response, len(captured)


def fill_fridge(fridge, owner, category, item_count=ITEM_COUNT):
    """Put items into the fridge, each with two changes of quantity."""
    today = timezone.localdate()
    items = [
        FridgeItem(
            fridge=fridge,
            category=category,
            name=f"Продукт {number:03d}",
            quantity=Decimal("100"),
            unit=ProductUnit.GRAM,
            expires_at=today + timedelta(days=number % 10),
            added_by=owner,
        )
        for number in range(item_count)
    ]
    FridgeItem.objects.bulk_create(items)
    earlier = timezone.now() - timedelta(hours=1)
    movements = []
    for item in items:
        movements.append(_build_movement(item, owner, "200", "200", earlier))
        movements.append(_build_movement(item, owner, "-100", "100", timezone.now()))
    StockMovement.objects.bulk_create(movements)
    return items


def _build_movement(item, user, delta, quantity_after, at):
    return StockMovement(
        fridge=item.fridge,
        item=item,
        item_name=item.name,
        unit=item.unit,
        delta=Decimal(delta),
        quantity_after=Decimal(quantity_after),
        reason=StockReason.MANUAL,
        user=user,
        at=at,
    )


@pytest.fixture
def owner():
    return make_user("anna")


@pytest.fixture
def fridge(owner):
    return create_fridge(owner, "Дача")


@pytest.fixture
def category():
    return make_category()


def test_items_list_of_200_items_makes_few_queries(owner, fridge, category):
    fill_fridge(fridge, owner, category)

    response, query_count = get_counting_queries(
        client_for(owner), f"/api/fridges/{fridge.pk}/items/", page_size=ITEM_COUNT
    )

    assert len(response.json()["results"]) == ITEM_COUNT
    assert query_count <= MAX_ITEMS_QUERIES


def test_items_list_queries_do_not_grow_with_the_items(owner, fridge, category):
    api_client = client_for(owner)
    url = f"/api/fridges/{fridge.pk}/items/"
    fill_fridge(fridge, owner, category, item_count=5)
    _, few_queries = get_counting_queries(api_client, url, page_size=ITEM_COUNT)
    fill_fridge(fridge, owner, category, item_count=ITEM_COUNT)

    _, many_queries = get_counting_queries(api_client, url, page_size=ITEM_COUNT)

    assert many_queries == few_queries


def test_items_list_of_200_items_answers_in_under_200_ms(owner, fridge, category):
    fill_fridge(fridge, owner, category)
    api_client = client_for(owner)
    url = f"/api/fridges/{fridge.pk}/items/"
    api_client.get(url, {"page_size": ITEM_COUNT})  # warm-up: caches, imports

    durations = []
    for _ in range(TIMING_ATTEMPTS):
        started = time.perf_counter()
        response = api_client.get(url, {"page_size": ITEM_COUNT})
        durations.append(time.perf_counter() - started)

    assert response.status_code == 200
    # The best of a few runs, so a busy CI machine does not fail the test.
    assert min(durations) < MAX_ITEMS_SECONDS


def test_items_list_with_search_and_category_makes_few_queries(owner, fridge, category):
    fill_fridge(fridge, owner, category)

    _, query_count = get_counting_queries(
        client_for(owner),
        f"/api/fridges/{fridge.pk}/items/",
        search="Продукт 1",
        category=category.slug,
    )

    assert query_count <= MAX_ITEMS_QUERIES


def test_use_first_list_makes_few_queries(owner, fridge, category):
    fill_fridge(fridge, owner, category)

    response, query_count = get_counting_queries(
        client_for(owner), f"/api/fridges/{fridge.pk}/items/use-first/"
    )

    assert len(response.json()["items"]) == 50
    assert query_count <= MAX_ITEMS_QUERIES


def test_activity_list_makes_few_queries(owner, fridge, category):
    fill_fridge(fridge, owner, category, item_count=60)

    response, query_count = get_counting_queries(
        client_for(owner), f"/api/fridges/{fridge.pk}/activity/"
    )

    assert len(response.json()["activity"]) == 50
    assert query_count <= MAX_QUERIES_PER_REQUEST


def test_fridges_list_makes_few_queries(owner):
    for number in range(PAGE_SIZE):
        create_fridge(owner, f"Холодильник {number}")

    _, query_count = get_counting_queries(client_for(owner), "/api/fridges/")

    assert query_count <= MAX_QUERIES_PER_REQUEST


def test_members_list_makes_few_queries(owner, fridge):
    for number in range(10):
        add_member(fridge, make_user(f"member{number}"))
    for number in range(5):
        pending = make_user(f"pending{number}")
        add_member(fridge, pending, status=MembershipStatus.PENDING)

    _, query_count = get_counting_queries(
        client_for(owner), f"/api/fridges/{fridge.pk}/members/"
    )

    assert query_count <= MAX_QUERIES_PER_REQUEST


def test_invites_list_makes_few_queries(owner, fridge):
    for number in range(10):
        creator = make_user(f"creator{number}")
        add_member(fridge, creator)
        FridgeInvite.objects.create(fridge=fridge, created_by=creator, max_uses=3)

    _, query_count = get_counting_queries(
        client_for(owner), f"/api/fridges/{fridge.pk}/invites/"
    )

    assert query_count <= MAX_QUERIES_PER_REQUEST


def test_shopping_lists_make_few_queries(owner, fridge):
    for number in range(5):
        shopping_list = ShoppingList.objects.create(
            fridge=fridge, name=f"Список {number}", created_by=owner
        )
        ShoppingItem.objects.bulk_create(
            [
                ShoppingItem(
                    shopping_list=shopping_list,
                    name=f"Покупка {position}",
                    quantity=Decimal("1"),
                    unit=ProductUnit.PIECE,
                    position=position,
                )
                for position in range(20)
            ]
        )

    _, query_count = get_counting_queries(
        client_for(owner), f"/api/fridges/{fridge.pk}/shopping-lists/"
    )

    assert query_count <= MAX_QUERIES_PER_REQUEST


def test_recipes_list_makes_few_queries(owner):
    Recipe.objects.bulk_create(
        [Recipe(user=owner, title=f"Рецепт {number}") for number in range(30)]
    )

    response, query_count = get_counting_queries(client_for(owner), "/api/recipes/")

    assert len(response.json()["results"]) == PAGE_SIZE
    assert query_count <= MAX_QUERIES_PER_REQUEST


def test_recipes_search_makes_few_queries(owner):
    Recipe.objects.bulk_create(
        [Recipe(user=owner, title=f"Борщ {number}") for number in range(30)]
    )

    _, query_count = get_counting_queries(
        client_for(owner), "/api/recipes/", search="борщ"
    )

    assert query_count <= MAX_QUERIES_PER_REQUEST


def test_food_log_list_makes_few_queries(owner):
    today = timezone.localdate()
    FoodLog.objects.bulk_create(
        [
            FoodLog(
                user=owner,
                day=today,
                meal=FoodMeal.LUNCH,
                name=f"Страва {number}",
                amount_g=Decimal("100"),
                kcal_per_100g=Decimal("50"),
                protein_per_100g=Decimal("5"),
                fat_per_100g=Decimal("2"),
                carbs_per_100g=Decimal("8"),
                kcal=Decimal("50"),
                protein_g=Decimal("5"),
                fat_g=Decimal("2"),
                carbs_g=Decimal("8"),
            )
            for number in range(30)
        ]
    )

    response, query_count = get_counting_queries(
        client_for(owner), "/api/food-logs/", date=today.isoformat()
    )

    assert len(response.json()["entries"]) == 30
    assert query_count <= MAX_QUERIES_PER_REQUEST


def test_chef_conversation_list_makes_few_queries(owner, fridge):
    ChefConversation.objects.bulk_create(
        [ChefConversation(user=owner, fridge=fridge) for _ in range(30)]
    )

    response, query_count = get_counting_queries(
        client_for(owner), "/api/chef/conversations/"
    )

    assert len(response.json()["results"]) == PAGE_SIZE
    assert query_count <= MAX_QUERIES_PER_REQUEST


@pytest.mark.parametrize(
    ("table", "index_name", "columns"),
    [
        ("products_fridgeitem", "fridge_item_fridge_name", ["fridge_id", "name", "id"]),
        (
            "products_fridgeitem",
            "fridge_item_fridge_expiry",
            ["fridge_id", "expires_at"],
        ),
        (
            "products_stockmovement",
            "stock_move_fridge_recent",
            ["fridge_id", "at", "id"],
        ),
        ("products_stockmovement", "stock_move_item_recent", ["item_id", "at", "id"]),
        (
            "recipes_recipe",
            "recipes_recipe_user_recent",
            ["user_id", "created_at", "id"],
        ),
    ],
)
def test_list_index_exists(table, index_name, columns):
    with connection.cursor() as cursor:
        constraints = connection.introspection.get_constraints(cursor, table)

    assert index_name in constraints
    assert constraints[index_name]["columns"] == columns
