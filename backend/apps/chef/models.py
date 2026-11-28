"""Chef models: conversations with the AI Chef and their messages.

A conversation belongs to one user and one fridge: the Chef answers with
that fridge's food in mind. Every conversation starts with the same fixed
greeting (``services/conversations.py``), saved as its first message.

A message has a role, a text and, for the Chef's answers, the recipes it
suggested as structured data (see ``services/replies.py`` for the shape).
"""

import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone


class ChefMessageRole(models.TextChoices):
    """Who said a message."""

    USER = "user", "Користувач"
    ASSISTANT = "assistant", "Асистент"


class ChefConversation(models.Model):
    """One chat of one user about the food of one fridge."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="chef_conversations",
    )
    fridge = models.ForeignKey(
        "fridges.Fridge",
        on_delete=models.CASCADE,
        related_name="chef_conversations",
    )
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(
                fields=["user", "-created_at"],
                name="chef_conversation_user_recent",
            ),
        ]

    def __str__(self):
        return f"{self.user} / {self.fridge}"


class ChefMessage(models.Model):
    """One message of a conversation, from the user or from the Chef."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    conversation = models.ForeignKey(
        ChefConversation,
        on_delete=models.CASCADE,
        related_name="messages",
    )
    role = models.CharField(max_length=9, choices=ChefMessageRole.choices)
    text = models.TextField()
    recipes = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["created_at", "id"]

    def __str__(self):
        return f"{self.role}: {self.text[:40]}"
