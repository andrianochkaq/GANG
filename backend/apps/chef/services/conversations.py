"""Conversations with the AI Chef: start one, say something in it.

The first message of every conversation is ``CHEF_GREETING``. It is saved
here by the code, never asked from the model, so it is always the same.

Saying something asks the model first and saves the person's message and
the Chef's answer together afterwards: when the Chef cannot answer, nothing
is saved and the person can send the message again.
"""

from dataclasses import dataclass

from django.db import transaction

from apps.fridges.models import Fridge

from ..models import ChefConversation, ChefMessage, ChefMessageRole
from .replies import build_chef_reply

CHEF_GREETING = "Привітик! Що ти сьогодні хочеш поїсти?"
HISTORY_MESSAGE_LIMIT = 10


class FridgeNotFoundError(Exception):
    """The fridge does not exist or the user is not its active member."""


@dataclass(frozen=True)
class SentMessages:
    """What one ``send_message`` saved."""

    user_message: ChefMessage
    assistant_message: ChefMessage


def start_conversation(user, fridge_id):
    """Start a conversation of ``user`` about a fridge, with the greeting."""
    fridge = Fridge.objects.visible_to(user).filter(pk=fridge_id).first()
    if fridge is None:
        raise FridgeNotFoundError(str(fridge_id))
    with transaction.atomic():
        conversation = ChefConversation.objects.create(user=user, fridge=fridge)
        ChefMessage.objects.create(
            conversation=conversation,
            role=ChefMessageRole.ASSISTANT,
            text=CHEF_GREETING,
        )
    return conversation


def send_message(conversation, text):
    """Save ``text`` and the Chef's answer to it; return both messages.

    Raises ``ChefUnavailableError`` (nothing saved) when there is no answer.
    """
    latest = conversation.messages.order_by("-created_at", "-id")[
        :HISTORY_MESSAGE_LIMIT
    ]
    history = list(latest)[::-1]
    reply = build_chef_reply(conversation, history, text)
    with transaction.atomic():
        user_message = ChefMessage.objects.create(
            conversation=conversation,
            role=ChefMessageRole.USER,
            text=text,
        )
        assistant_message = ChefMessage.objects.create(
            conversation=conversation,
            role=ChefMessageRole.ASSISTANT,
            text=reply.text,
            recipes=reply.recipes,
        )
    return SentMessages(user_message, assistant_message)
