"""Serializers of the AI Chef API."""

from rest_framework import serializers

from .models import ChefConversation, ChefMessage

MAX_USER_MESSAGE_LENGTH = 2000


class ChefMessageSerializer(serializers.ModelSerializer):
    """A message as the client sees it; ``recipes`` is empty for the user's."""

    class Meta:
        model = ChefMessage
        fields = ["id", "role", "text", "recipes", "created_at"]
        read_only_fields = fields


class ChefConversationSerializer(serializers.ModelSerializer):
    """A conversation with its whole history, the oldest message first."""

    messages = ChefMessageSerializer(many=True, read_only=True)

    class Meta:
        model = ChefConversation
        fields = ["id", "fridge", "created_at", "messages"]
        read_only_fields = fields


class ChefConversationListSerializer(serializers.ModelSerializer):
    class Meta:
        model = ChefConversation
        fields = ["id", "fridge", "created_at"]
        read_only_fields = fields


class ChefConversationCreateSerializer(serializers.Serializer):
    fridge = serializers.UUIDField()


class ChefConversationQuerySerializer(serializers.Serializer):
    """The optional filter of the list: only one fridge's conversations."""

    fridge = serializers.UUIDField(required=False)


class ChefMessageCreateSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=MAX_USER_MESSAGE_LENGTH)


class ChefMessagePairSerializer(serializers.Serializer):
    """What sending a message returns: the person's message and the answer."""

    user_message = ChefMessageSerializer()
    assistant_message = ChefMessageSerializer()
