import uuid

import pytest
from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APIClient

from apps.chef.models import ChefConversation
from apps.chef.services import conversations
from apps.chef.services.conversations import CHEF_GREETING
from apps.chef.services.replies import ChefReply, ChefUnavailableError
from apps.fridges.models import MembershipStatus
from apps.fridges.services import create_fridge
from apps.products.tests.factories import add_member, make_user

pytestmark = pytest.mark.django_db

LOCAL_MEMORY_CACHE = {
    "default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}
}
MESSAGES_PER_HOUR = 30


def conversations_url():
    return "/api/chef/conversations/"


def conversation_url(conversation):
    return f"{conversations_url()}{conversation.pk}/"


def messages_url(conversation):
    return f"{conversation_url(conversation)}messages/"


def client_for(user):
    api_client = APIClient()
    api_client.force_authenticate(user=user)
    return api_client


@pytest.fixture(autouse=True)
def use_memory_cache():
    with override_settings(CACHES=LOCAL_MEMORY_CACHE):
        cache.clear()
        yield
        cache.clear()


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
def chef(monkeypatch):
    """Replace the Chef's answer."""
    state = {"error": None, "reply": ChefReply("Зроби омлет.", [{"title": "Омлет"}])}

    def fake_build(conversation, history, text):
        if state["error"]:
            raise state["error"]
        return state["reply"]

    monkeypatch.setattr(conversations, "build_chef_reply", fake_build)
    return state


@pytest.fixture
def conversation(owner, fridge):
    response = client_for(owner).post(conversations_url(), {"fridge": str(fridge.pk)})
    return ChefConversation.objects.get(pk=response.data["id"])


def test_starting_a_conversation_returns_it_with_the_greeting(owner, fridge):
    response = client_for(owner).post(conversations_url(), {"fridge": str(fridge.pk)})

    assert response.status_code == 201
    assert response.data["fridge"] == fridge.pk
    messages = response.data["messages"]
    assert [(m["role"], m["text"]) for m in messages] == [("assistant", CHEF_GREETING)]
    assert messages[0]["recipes"] == []


def test_starting_a_conversation_in_a_foreign_fridge_is_404(stranger, fridge):
    response = client_for(stranger).post(
        conversations_url(), {"fridge": str(fridge.pk)}
    )

    assert response.status_code == 404
    assert response.data["code"] == "fridge_not_found"
    assert ChefConversation.objects.count() == 0


def test_starting_a_conversation_needs_a_fridge(owner):
    response = client_for(owner).post(conversations_url(), {})

    assert response.status_code == 400
    assert "fridge" in response.data["fields"]


def test_the_chef_api_needs_a_signed_in_user(conversation):
    api_client = APIClient()

    assert api_client.get(conversations_url()).status_code == 401
    assert api_client.get(conversation_url(conversation)).status_code == 401
    assert (
        api_client.post(messages_url(conversation), {"text": "Привіт"}).status_code
        == 401
    )


def test_sending_a_message_returns_it_with_the_answer(owner, conversation, chef):
    response = client_for(owner).post(
        messages_url(conversation), {"text": "Що з яєць?"}
    )

    assert response.status_code == 201
    assert response.data["user_message"]["role"] == "user"
    assert response.data["user_message"]["text"] == "Що з яєць?"
    assert response.data["assistant_message"]["role"] == "assistant"
    assert response.data["assistant_message"]["text"] == "Зроби омлет."
    assert response.data["assistant_message"]["recipes"] == [{"title": "Омлет"}]


def test_the_history_is_still_there_after_a_reload(owner, conversation, chef):
    client_for(owner).post(messages_url(conversation), {"text": "Що з яєць?"})

    response = client_for(owner).get(conversation_url(conversation))

    assert response.status_code == 200
    assert [m["text"] for m in response.data["messages"]] == [
        CHEF_GREETING,
        "Що з яєць?",
        "Зроби омлет.",
    ]
    assert response.data["messages"][0]["text"] == CHEF_GREETING


@pytest.mark.parametrize("text", ["", "   ", "я" * 2001])
def test_a_wrong_message_text_is_400(owner, conversation, chef, text):
    response = client_for(owner).post(messages_url(conversation), {"text": text})

    assert response.status_code == 400
    assert "text" in response.data["fields"]
    assert conversation.messages.count() == 1


def test_a_message_gets_503_when_the_chef_cannot_answer(owner, conversation, chef):
    chef["error"] = ChefUnavailableError("down")

    response = client_for(owner).post(messages_url(conversation), {"text": "Привіт"})

    assert response.status_code == 503
    assert response.data["code"] == "chef_unavailable"
    assert conversation.messages.count() == 1


def test_a_conversation_of_another_user_is_404(stranger, fridge, conversation, chef):
    add_member(fridge, stranger)
    api_client = client_for(stranger)

    assert api_client.get(conversation_url(conversation)).status_code == 404
    response = api_client.post(messages_url(conversation), {"text": "Привіт"})
    assert response.status_code == 404


def test_a_conversation_is_hidden_when_the_user_left_the_fridge(owner, fridge, chef):
    member = make_user("olga")
    membership = add_member(fridge, member)
    api_client = client_for(member)
    created = api_client.post(conversations_url(), {"fridge": str(fridge.pk)})
    url = f"{conversations_url()}{created.data['id']}/"
    assert api_client.get(url).status_code == 200

    membership.status = MembershipStatus.PENDING
    membership.save()

    assert api_client.get(url).status_code == 404


def test_an_unknown_conversation_is_404(owner):
    response = client_for(owner).get(f"{conversations_url()}{uuid.uuid4()}/")

    assert response.status_code == 404


def test_the_list_shows_only_my_conversations_and_can_filter_by_fridge(
    owner, fridge, stranger
):
    other_fridge = create_fridge(owner, "Квартира")
    api_client = client_for(owner)
    first = api_client.post(conversations_url(), {"fridge": str(fridge.pk)})
    second = api_client.post(conversations_url(), {"fridge": str(other_fridge.pk)})
    client_for(stranger).post(
        conversations_url(), {"fridge": str(create_fridge(stranger, "Гараж").pk)}
    )

    everything = api_client.get(conversations_url())
    filtered = api_client.get(conversations_url(), {"fridge": str(fridge.pk)})

    assert [row["id"] for row in everything.data["results"]] == [
        second.data["id"],
        first.data["id"],
    ]
    assert [row["id"] for row in filtered.data["results"]] == [first.data["id"]]
    assert "messages" not in everything.data["results"][0]


def test_the_list_rejects_a_wrong_fridge_filter(owner):
    response = client_for(owner).get(conversations_url(), {"fridge": "not-a-uuid"})

    assert response.status_code == 400


def test_the_31st_message_in_an_hour_is_throttled(owner, conversation, chef):
    api_client = client_for(owner)
    for _number in range(MESSAGES_PER_HOUR):
        response = api_client.post(messages_url(conversation), {"text": "Привіт"})
        assert response.status_code == 201

    response = api_client.post(messages_url(conversation), {"text": "Привіт"})

    assert response.status_code == 429


def test_reading_is_not_throttled(owner, conversation, chef):
    api_client = client_for(owner)
    for _number in range(MESSAGES_PER_HOUR + 1):
        assert api_client.get(conversation_url(conversation)).status_code == 200
