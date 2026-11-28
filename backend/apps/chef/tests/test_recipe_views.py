import uuid
from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.chef.models import (
    ChefConversation,
    ChefMessage,
    ChefMessageRole,
    ChefRecipeView,
)
from apps.chef.services.recipe_views import (
    RecipeAlreadyAnsweredError,
    RecipeNotFoundError,
    answer_recipe_view,
    list_pending_recipe_views,
    record_recipe_view,
)
from apps.fridges.models import MembershipStatus
from apps.fridges.services import create_fridge
from apps.products.tests.factories import add_member, make_user

pytestmark = pytest.mark.django_db

RECIPES = [
    {"title": "Омлет", "servings": 2},
    {"title": "Млинці", "servings": 4},
]


def recipe_views_url():
    return "/api/chef/recipe-views/"


def pending_url():
    return f"{recipe_views_url()}pending/"


def answer_url(recipe_view_id):
    return f"{recipe_views_url()}{recipe_view_id}/answer/"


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
def stranger():
    return make_user("petro")


@pytest.fixture
def message(owner, fridge):
    conversation = ChefConversation.objects.create(user=owner, fridge=fridge)
    return ChefMessage.objects.create(
        conversation=conversation,
        role=ChefMessageRole.ASSISTANT,
        text="Зроби омлет.",
        recipes=RECIPES,
    )


def open_recipe(user, message, recipe_index=0):
    body = {"message": str(message.pk), "recipe_index": recipe_index}
    return client_for(user).post(recipe_views_url(), body, format="json")


def age_view(recipe_view, hours):
    viewed_at = timezone.now() - timedelta(hours=hours)
    ChefRecipeView.objects.filter(pk=recipe_view.pk).update(viewed_at=viewed_at)


def test_opening_a_recipe_records_it(owner, message):
    recipe_view = record_recipe_view(owner, message.pk, 1)

    assert recipe_view.title == "Млинці"
    assert recipe_view.recipe_index == 1
    assert recipe_view.answered_at is None
    assert recipe_view.is_cooked is None


def test_opening_the_same_recipe_again_keeps_one_record(owner, message):
    first = record_recipe_view(owner, message.pk, 0)
    age_view(first, 5)

    second = record_recipe_view(owner, message.pk, 0)

    assert second.pk == first.pk
    assert ChefRecipeView.objects.count() == 1
    assert second.viewed_at > timezone.now() - timedelta(minutes=1)


def test_opening_an_answered_recipe_again_does_not_ask_again(owner, message):
    first = record_recipe_view(owner, message.pk, 0)
    answer_recipe_view(first, True)

    again = record_recipe_view(owner, message.pk, 0)

    assert again.answered_at is not None
    assert list(list_pending_recipe_views(owner)) == []


def test_a_recipe_that_does_not_exist_is_not_recorded(owner, message):
    with pytest.raises(RecipeNotFoundError):
        record_recipe_view(owner, message.pk, 2)
    with pytest.raises(RecipeNotFoundError):
        record_recipe_view(owner, uuid.uuid4(), 0)


def test_the_message_of_the_user_is_not_the_message_of_someone_else(stranger, message):
    with pytest.raises(RecipeNotFoundError):
        record_recipe_view(stranger, message.pk, 0)


def test_a_message_of_the_user_is_not_a_recipe_source(owner, message):
    user_message = ChefMessage.objects.create(
        conversation=message.conversation,
        role=ChefMessageRole.USER,
        text="Що зготувати?",
        recipes=RECIPES,
    )

    with pytest.raises(RecipeNotFoundError):
        record_recipe_view(owner, user_message.pk, 0)


def test_pending_lists_only_the_last_24_hours(owner, message):
    fresh = record_recipe_view(owner, message.pk, 0)
    old = record_recipe_view(owner, message.pk, 1)
    age_view(old, 25)

    assert list(list_pending_recipe_views(owner)) == [fresh]


def test_pending_leaves_out_the_recipes_of_a_fridge_the_user_cannot_use(fridge):
    member = make_user("olga")
    membership = add_member(fridge, member)
    conversation = ChefConversation.objects.create(user=member, fridge=fridge)
    member_message = ChefMessage.objects.create(
        conversation=conversation,
        role=ChefMessageRole.ASSISTANT,
        text="Зроби омлет.",
        recipes=RECIPES,
    )
    record_recipe_view(member, member_message.pk, 0)
    membership.status = MembershipStatus.PENDING
    membership.save(update_fields=["status"])

    assert list(list_pending_recipe_views(member)) == []


def test_answering_takes_the_recipe_off_the_pending_list(owner, message):
    recipe_view = record_recipe_view(owner, message.pk, 0)

    answered = answer_recipe_view(recipe_view, False)

    assert answered.is_cooked is False
    assert answered.answered_at is not None
    assert list(list_pending_recipe_views(owner)) == []


def test_an_answer_cannot_be_changed(owner, message):
    recipe_view = record_recipe_view(owner, message.pk, 0)
    answer_recipe_view(recipe_view, True)

    with pytest.raises(RecipeAlreadyAnsweredError):
        answer_recipe_view(recipe_view, False)

    recipe_view.refresh_from_db()
    assert recipe_view.is_cooked is True


def test_api_records_an_opened_recipe(owner, message, fridge):
    response = open_recipe(owner, message, 1)

    assert response.status_code == 201
    assert response.data["title"] == "Млинці"
    assert response.data["message"] == str(message.pk)
    assert response.data["fridge"] == str(fridge.pk)
    assert response.data["recipe"] == RECIPES[1]
    assert response.data["answered_at"] is None


def test_api_refuses_a_recipe_that_does_not_exist(owner, message):
    response = open_recipe(owner, message, 5)

    assert response.status_code == 404
    assert response.data["code"] == "recipe_not_found"


def test_api_hides_the_messages_of_other_people(stranger, message):
    response = open_recipe(stranger, message, 0)

    assert response.status_code == 404


def test_api_checks_the_body(owner, message):
    response = client_for(owner).post(
        recipe_views_url(), {"message": "x", "recipe_index": -1}, format="json"
    )

    assert response.status_code == 400
    assert set(response.data["fields"]) == {"message", "recipe_index"}


def test_api_lists_pending_recipes(owner, message):
    open_recipe(owner, message, 0)
    old = record_recipe_view(owner, message.pk, 1)
    age_view(old, 30)

    response = client_for(owner).get(pending_url())

    assert response.status_code == 200
    titles = [entry["title"] for entry in response.data["recipe_views"]]
    assert titles == ["Омлет"]


def test_api_pending_is_empty_for_another_user(stranger, owner, message):
    open_recipe(owner, message, 0)

    response = client_for(stranger).get(pending_url())

    assert response.status_code == 200
    assert response.data["recipe_views"] == []


def test_api_answer_removes_the_recipe_from_the_pending_list(owner, message):
    opened = open_recipe(owner, message, 0)

    response = client_for(owner).post(
        answer_url(opened.data["id"]), {"is_cooked": True}, format="json"
    )
    pending = client_for(owner).get(pending_url())

    assert response.status_code == 200
    assert response.data["is_cooked"] is True
    assert response.data["answered_at"] is not None
    assert pending.data["recipe_views"] == []


def test_api_answer_twice_is_refused(owner, message):
    opened = open_recipe(owner, message, 0)
    client_for(owner).post(
        answer_url(opened.data["id"]), {"is_cooked": False}, format="json"
    )

    response = client_for(owner).post(
        answer_url(opened.data["id"]), {"is_cooked": True}, format="json"
    )

    assert response.status_code == 400
    assert response.data["code"] == "recipe_already_answered"


def test_api_answer_needs_a_yes_or_no(owner, message):
    opened = open_recipe(owner, message, 0)

    response = client_for(owner).post(answer_url(opened.data["id"]), {}, format="json")

    assert response.status_code == 400
    assert "is_cooked" in response.data["fields"]


def test_api_answer_of_someone_else_is_not_found(stranger, owner, message):
    opened = open_recipe(owner, message, 0)

    response = client_for(stranger).post(
        answer_url(opened.data["id"]), {"is_cooked": True}, format="json"
    )

    assert response.status_code == 404
    assert ChefRecipeView.objects.get().answered_at is None


def test_api_needs_signing_in():
    response = APIClient().get(pending_url())

    assert response.status_code in (401, 403)
