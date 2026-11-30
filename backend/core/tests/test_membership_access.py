"""One test per viewset: a person outside the fridge gets 404, not 403.

A stranger, a person whose request to join is still waiting and a person
who has left must all see the same answer as for an id that does not
exist, so nobody can probe which fridges exist. Recipes, water and food
belong to one person, so for them the "stranger" is another user.
"""

import uuid
from datetime import date
from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from apps.chef.models import (
    ChefConversation,
    ChefMessage,
    ChefMessageRole,
    ChefRecipeView,
)
from apps.fridges.models import FridgeMembership, MembershipStatus
from apps.fridges.services import create_fridge
from apps.nutrition.models import FoodLog, FoodMeal, WaterLog
from apps.products.tests.factories import (
    add_member,
    make_category,
    make_item,
    make_user,
)
from apps.receipts.models import Receipt, ReceiptImageType
from apps.recipes.models import Recipe
from apps.shopping.models import ShoppingItem, ShoppingList

pytestmark = pytest.mark.django_db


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


@pytest.fixture(params=["stranger", "pending", "left"])
def outsider(request, fridge):
    """Three kinds of people who are not active members of the fridge."""
    person = make_user("olha")
    if request.param == "pending":
        add_member(fridge, person, status=MembershipStatus.PENDING)
    if request.param == "left":
        add_member(fridge, person)
        FridgeMembership.objects.filter(fridge=fridge, user=person).delete()
    return person


@pytest.fixture
def item(fridge):
    return make_item(fridge, make_category())


@pytest.fixture
def shopping_list(fridge):
    return ShoppingList.objects.create(fridge=fridge, name="Субота")


@pytest.fixture
def shopping_item(shopping_list):
    return ShoppingItem.objects.create(
        shopping_list=shopping_list,
        name="Хліб",
        quantity=Decimal("1"),
        unit="ml",
    )


def test_fridge_viewset_hides_the_fridge(fridge, outsider):
    api_client = client_for(outsider)

    assert api_client.get(f"/api/fridges/{fridge.pk}/").status_code == 404
    assert api_client.delete(f"/api/fridges/{fridge.pk}/").status_code == 404
    assert str(fridge.pk) not in api_client.get("/api/fridges/").content.decode()


def test_fridge_item_viewset_hides_the_items(fridge, item, outsider):
    api_client = client_for(outsider)
    base = f"/api/fridges/{fridge.pk}/items/"

    assert api_client.get(base).status_code == 404
    assert api_client.get(f"{base}{item.pk}/").status_code == 404
    assert api_client.patch(f"{base}{item.pk}/", {}, format="json").status_code == 404
    assert api_client.delete(f"{base}{item.pk}/").status_code == 404


def test_shopping_list_viewset_hides_the_lists(fridge, shopping_list, outsider):
    api_client = client_for(outsider)
    base = f"/api/fridges/{fridge.pk}/shopping-lists/"

    assert api_client.get(base).status_code == 404
    assert api_client.get(f"{base}{shopping_list.pk}/").status_code == 404
    patch = api_client.patch(f"{base}{shopping_list.pk}/", {}, format="json")
    assert patch.status_code == 404


def test_shopping_item_viewset_hides_the_items(
    fridge, shopping_list, shopping_item, outsider
):
    api_client = client_for(outsider)
    base = f"/api/fridges/{fridge.pk}/shopping-lists/{shopping_list.pk}/items/"

    assert api_client.post(base, {}, format="json").status_code == 404
    assert api_client.patch(f"{base}{shopping_item.pk}/", {}).status_code == 404
    assert api_client.delete(f"{base}{shopping_item.pk}/").status_code == 404
    assert ShoppingItem.objects.filter(pk=shopping_item.pk).exists()


def test_receipt_viewset_hides_the_receipts(fridge, owner, outsider):
    receipt = Receipt.objects.create(
        fridge=fridge,
        uploaded_by=owner,
        image="receipts/test.jpg",
        content_type=ReceiptImageType.JPEG,
        size_bytes=10,
    )

    url = f"/api/fridges/{fridge.pk}/receipts/{receipt.pk}/"

    response = client_for(outsider).get(url)

    assert response.status_code == 404


def build_conversation(user, fridge):
    conversation = ChefConversation.objects.create(user=user, fridge=fridge)
    message = ChefMessage.objects.create(
        conversation=conversation,
        role=ChefMessageRole.ASSISTANT,
        text="Борщ",
        recipes=[{"title": "Борщ"}],
    )
    return conversation, message


def test_chef_conversation_viewset_hides_a_conversation_of_a_fridge_left(
    fridge, outsider
):
    # The conversation is theirs, but the fridge is not any more.
    conversation, _ = build_conversation(outsider, fridge)
    api_client = client_for(outsider)

    detail = api_client.get(f"/api/chef/conversations/{conversation.pk}/")
    assert detail.status_code == 404
    listing = api_client.get("/api/chef/conversations/")
    assert str(conversation.pk) not in listing.content.decode()


def test_chef_conversation_viewset_hides_the_conversation_of_another_user(
    fridge, owner
):
    conversation, _ = build_conversation(owner, fridge)
    member = make_user("petro")
    add_member(fridge, member)

    response = client_for(member).get(f"/api/chef/conversations/{conversation.pk}/")

    assert response.status_code == 404


def test_chef_recipe_view_viewset_hides_the_views_of_a_fridge_left(fridge, outsider):
    _, message = build_conversation(outsider, fridge)
    recipe_view = ChefRecipeView.objects.create(
        user=outsider, message=message, recipe_index=0, title="Борщ"
    )

    response = client_for(outsider).post(
        f"/api/chef/recipe-views/{recipe_view.pk}/answer/",
        {"is_cooked": True},
        format="json",
    )

    recipe_view.refresh_from_db()
    assert response.status_code == 404
    assert recipe_view.answered_at is None


def test_recipe_viewset_hides_the_recipes_of_another_user(owner):
    recipe = Recipe.objects.create(user=owner, title="Млинці")
    other = client_for(make_user("petro"))
    url = f"/api/recipes/{recipe.pk}/"

    assert other.get(url).status_code == 404
    assert other.patch(url, {"title": "Моє"}, format="json").status_code == 404
    assert other.delete(url).status_code == 404
    assert Recipe.objects.get(pk=recipe.pk).title == "Млинці"


def test_water_entry_viewset_hides_the_drinks_of_another_user(owner):
    entry = WaterLog.objects.create(user=owner, amount_ml=250)

    response = client_for(make_user("petro")).delete(f"/api/water/entries/{entry.pk}/")

    assert response.status_code == 404
    assert WaterLog.objects.filter(pk=entry.pk).exists()


def test_food_log_viewset_hides_the_entries_of_another_user(owner):
    entry = FoodLog.objects.create(
        user=owner,
        day=date(2026, 11, 20),
        meal=FoodMeal.LUNCH,
        name="Борщ",
        amount_g=Decimal("300"),
        kcal_per_100g=Decimal("50"),
        protein_per_100g=Decimal("2"),
        fat_per_100g=Decimal("2"),
        carbs_per_100g=Decimal("6"),
        kcal=Decimal("150"),
        protein_g=Decimal("6"),
        fat_g=Decimal("6"),
        carbs_g=Decimal("18"),
    )
    other = client_for(make_user("petro"))
    url = f"/api/food-logs/{entry.pk}/"

    assert other.get(url).status_code == 404
    assert other.patch(url, {"meal": "dinner"}, format="json").status_code == 404
    assert other.delete(url).status_code == 404
    assert FoodLog.objects.filter(pk=entry.pk).exists()


def test_an_id_that_does_not_exist_gives_the_same_answer(outsider):
    api_client = client_for(outsider)

    assert api_client.get(f"/api/fridges/{uuid.uuid4()}/").status_code == 404
    assert api_client.get(f"/api/fridges/{uuid.uuid4()}/items/").status_code == 404
