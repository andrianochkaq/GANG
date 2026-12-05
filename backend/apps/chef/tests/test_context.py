from datetime import timedelta
from types import SimpleNamespace

import pytest
from django.utils import timezone

from apps.accounts.models import UserProfile
from apps.chef.models import ChefConversation
from apps.chef.services.context import (
    MAX_USE_FIRST_ITEMS,
    build_chef_context,
    read_nutrition_goal,
)
from apps.fridges.services import create_fridge
from apps.products.tests.factories import make_category, make_item, make_user

pytestmark = pytest.mark.django_db


@pytest.fixture
def conversation():
    user = make_user("anna")
    return ChefConversation.objects.create(
        user=user, fridge=create_fridge(user, "Дача")
    )


def test_the_context_has_the_name_and_the_gender_of_the_user(conversation):
    conversation.user.name = "Анна"
    conversation.user.gender = "female"

    context = build_chef_context(conversation)

    assert context["user"] == {"name": "Анна", "gender": "female"}


def test_the_nickname_stands_in_for_an_empty_name(conversation):
    context = build_chef_context(conversation)

    assert context["user"] == {"name": "anna", "gender": "unset"}


def test_the_context_lists_the_items_with_quantity_and_expiry(conversation):
    dairy = make_category("dairy", "Молочне")
    tomorrow = timezone.localdate() + timedelta(days=1)
    make_item(
        conversation.fridge,
        dairy,
        name="Молоко",
        quantity="1.500",
        unit="l",
        expires_at=tomorrow,
    )

    context = build_chef_context(conversation)

    assert context["fridge_items"] == [
        {
            "name": "Молоко",
            "quantity": "1.5",
            "unit": "l",
            "expires_at": tomorrow.isoformat(),
        }
    ]


def test_only_the_items_of_this_fridge_are_in_the_context(conversation):
    dairy = make_category("dairy", "Молочне")
    other_fridge = create_fridge(conversation.user, "Квартира")
    make_item(other_fridge, dairy, name="Сир")

    assert build_chef_context(conversation)["fridge_items"] == []


def test_use_first_lists_the_most_urgent_item_first(conversation):
    dairy = make_category("dairy", "Молочне")
    today = timezone.localdate()
    make_item(conversation.fridge, dairy, name="Борошно")
    make_item(
        conversation.fridge,
        dairy,
        name="Йогурт",
        expires_at=today + timedelta(days=3),
    )
    make_item(
        conversation.fridge,
        dairy,
        name="Яйця",
        expires_at=today + timedelta(days=1),
    )

    context = build_chef_context(conversation)

    names = [item["name"] for item in context["use_first"]]
    assert names[:2] == ["Яйця", "Йогурт"]
    assert [item["name"] for item in context["fridge_items"]][0] == "Борошно"


def test_use_first_is_limited(conversation):
    dairy = make_category("dairy", "Молочне")
    for number in range(MAX_USE_FIRST_ITEMS + 2):
        make_item(conversation.fridge, dairy, name=f"Продукт {number:02d}")

    context = build_chef_context(conversation)

    assert len(context["use_first"]) == MAX_USE_FIRST_ITEMS


def test_there_is_no_goal_without_a_profile(conversation):
    assert build_chef_context(conversation)["nutrition_goal"] is None


def test_the_goal_is_given_when_calories_are_enabled():
    profile = SimpleNamespace(is_calories_enabled=True, kcal_goal=1800, goal="lose")
    user = SimpleNamespace(profile=profile)

    assert read_nutrition_goal(user) == {"kcal_goal": 1800, "goal": "lose"}


@pytest.mark.parametrize(
    "profile",
    [
        SimpleNamespace(is_calories_enabled=False, kcal_goal=1800, goal="lose"),
        SimpleNamespace(is_calories_enabled=True, kcal_goal=None, goal="lose"),
    ],
)
def test_the_goal_is_left_out_when_not_enabled_or_not_set(profile):
    assert read_nutrition_goal(SimpleNamespace(profile=profile)) is None


def test_the_goal_comes_from_a_real_profile(conversation):
    UserProfile.objects.create(
        user=conversation.user,
        is_calories_enabled=True,
        kcal_goal=1800,
        goal="lose",
    )

    context = build_chef_context(conversation)

    assert context["nutrition_goal"] == {"kcal_goal": 1800, "goal": "lose"}


def test_a_real_profile_with_calories_off_gives_no_goal(conversation):
    UserProfile.objects.create(user=conversation.user, kcal_goal=1800)

    assert build_chef_context(conversation)["nutrition_goal"] is None
