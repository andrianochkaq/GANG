"""Serializers of the AI Chef API."""

from rest_framework import serializers

from .models import ChefConversation, ChefMessage, ChefRecipeView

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


class ChefRecipeViewCreateSerializer(serializers.Serializer):
    """Which recipe was opened: a Chef message and the recipe's number in it."""

    message = serializers.UUIDField()
    recipe_index = serializers.IntegerField(min_value=0)


class ChefRecipeViewAnswerSerializer(serializers.Serializer):
    """The answer to «Ви це приготували?»."""

    is_cooked = serializers.BooleanField()


class ChefRecipeViewSerializer(serializers.ModelSerializer):
    """An opened recipe with the answer to the question, if there is one.

    ``recipe`` is the recipe as the Chef wrote it, so the question can be
    shown with its ingredients.
    """

    message = serializers.UUIDField(source="message_id", read_only=True)
    fridge = serializers.UUIDField(
        source="message.conversation.fridge_id", read_only=True
    )
    recipe = serializers.SerializerMethodField()

    class Meta:
        model = ChefRecipeView
        fields = [
            "id",
            "message",
            "fridge",
            "recipe_index",
            "title",
            "recipe",
            "viewed_at",
            "is_cooked",
            "answered_at",
        ]
        read_only_fields = fields

    def get_recipe(self, recipe_view):
        recipes = recipe_view.message.recipes
        if isinstance(recipes, list) and recipe_view.recipe_index < len(recipes):
            return recipes[recipe_view.recipe_index]
        return None


class ChefRecipeViewListSerializer(serializers.Serializer):
    """Recipes waiting for an answer, the newest first."""

    recipe_views = ChefRecipeViewSerializer(many=True)
