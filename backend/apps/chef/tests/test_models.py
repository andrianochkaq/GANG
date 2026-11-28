import pytest

from apps.chef.models import ChefConversation, ChefMessage, ChefMessageRole
from apps.fridges.services import create_fridge
from apps.products.tests.factories import make_user

pytestmark = pytest.mark.django_db


@pytest.fixture
def conversation():
    user = make_user("anna")
    return ChefConversation.objects.create(
        user=user, fridge=create_fridge(user, "Дача")
    )


def test_messages_come_oldest_first(conversation):
    for text in ("перше", "друге", "третє"):
        ChefMessage.objects.create(
            conversation=conversation, role=ChefMessageRole.USER, text=text
        )

    texts = [message.text for message in conversation.messages.all()]

    assert texts == ["перше", "друге", "третє"]


def test_a_message_has_no_recipes_by_default(conversation):
    message = ChefMessage.objects.create(
        conversation=conversation, role=ChefMessageRole.USER, text="Привіт"
    )

    assert message.recipes == []


def test_a_message_keeps_its_recipes(conversation):
    recipes = [{"title": "Омлет", "ingredients": [], "steps": ["Збий яйця."]}]
    message = ChefMessage.objects.create(
        conversation=conversation,
        role=ChefMessageRole.ASSISTANT,
        text="Ось рецепт",
        recipes=recipes,
    )

    message.refresh_from_db()

    assert message.recipes == recipes


def test_deleting_a_conversation_deletes_its_messages(conversation):
    ChefMessage.objects.create(
        conversation=conversation, role=ChefMessageRole.USER, text="Привіт"
    )

    conversation.delete()

    assert ChefMessage.objects.count() == 0


def test_newest_conversations_come_first(conversation):
    newer = ChefConversation.objects.create(
        user=conversation.user, fridge=conversation.fridge
    )

    assert list(ChefConversation.objects.all()) == [newer, conversation]
