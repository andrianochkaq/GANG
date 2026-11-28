import pytest

from apps.chef.models import ChefMessage, ChefMessageRole
from apps.chef.services import conversations
from apps.chef.services.conversations import (
    CHEF_GREETING,
    HISTORY_MESSAGE_LIMIT,
    FridgeNotFoundError,
    send_message,
    start_conversation,
)
from apps.chef.services.replies import ChefReply, ChefUnavailableError
from apps.fridges.models import MembershipStatus
from apps.fridges.services import create_fridge
from apps.products.tests.factories import add_member, make_user

pytestmark = pytest.mark.django_db


@pytest.fixture
def owner():
    return make_user("anna")


@pytest.fixture
def fridge(owner):
    return create_fridge(owner, "Дача")


@pytest.fixture
def reply(monkeypatch):
    """Replace the Chef's answer; ``calls`` records what it was asked."""
    state = {"calls": [], "error": None, "reply": ChefReply("Зроби омлет.", [])}

    def fake_build(conversation, history, text):
        state["calls"].append((list(history), text))
        if state["error"]:
            raise state["error"]
        return state["reply"]

    monkeypatch.setattr(conversations, "build_chef_reply", fake_build)
    return state


def test_a_new_conversation_starts_with_the_fixed_greeting(owner, fridge):
    conversation = start_conversation(owner, fridge.pk)

    messages = list(conversation.messages.all())

    assert conversation.user == owner
    assert conversation.fridge == fridge
    assert [(m.role, m.text) for m in messages] == [
        (ChefMessageRole.ASSISTANT, CHEF_GREETING)
    ]
    assert CHEF_GREETING == "Привітик! Що ти сьогодні хочеш поїсти?"


def test_a_member_can_start_a_conversation(fridge):
    member = make_user("olga")
    add_member(fridge, member)

    assert start_conversation(member, fridge.pk).user == member


@pytest.mark.parametrize("status", [None, MembershipStatus.PENDING])
def test_only_an_active_member_can_start_a_conversation(fridge, status):
    outsider = make_user("petro")
    if status is not None:
        add_member(fridge, outsider, status=status)

    with pytest.raises(FridgeNotFoundError):
        start_conversation(outsider, fridge.pk)


def test_send_message_saves_the_message_and_the_answer(owner, fridge, reply):
    conversation = start_conversation(owner, fridge.pk)
    recipes = [{"title": "Омлет"}]
    reply["reply"] = ChefReply("Зроби омлет.", recipes)

    sent = send_message(conversation, "Що з яєць?")

    assert sent.user_message.role == ChefMessageRole.USER
    assert sent.user_message.text == "Що з яєць?"
    assert sent.assistant_message.role == ChefMessageRole.ASSISTANT
    assert sent.assistant_message.recipes == recipes
    assert [m.text for m in conversation.messages.all()] == [
        CHEF_GREETING,
        "Що з яєць?",
        "Зроби омлет.",
    ]


def test_send_message_saves_nothing_when_the_chef_cannot_answer(owner, fridge, reply):
    conversation = start_conversation(owner, fridge.pk)
    reply["error"] = ChefUnavailableError("down")

    with pytest.raises(ChefUnavailableError):
        send_message(conversation, "Що з яєць?")

    assert conversation.messages.count() == 1


def test_send_message_gives_the_chef_the_last_messages_only(owner, fridge, reply):
    conversation = start_conversation(owner, fridge.pk)
    for number in range(HISTORY_MESSAGE_LIMIT + 5):
        ChefMessage.objects.create(
            conversation=conversation,
            role=ChefMessageRole.USER,
            text=f"повідомлення {number}",
        )

    send_message(conversation, "Нове")

    history, text = reply["calls"][0]
    assert text == "Нове"
    assert len(history) == HISTORY_MESSAGE_LIMIT
    assert history[-1].text == f"повідомлення {HISTORY_MESSAGE_LIMIT + 4}"
    assert history[0].text == "повідомлення 5"
