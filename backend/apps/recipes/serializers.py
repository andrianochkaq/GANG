"""Serializers of the recipes API."""

from rest_framework import serializers

from .models import (
    RECIPE_PHOTO_MESSAGES,
    Recipe,
    RecipeIngredient,
    RecipeSource,
    RecipeStep,
)

MAX_INGREDIENTS = 50
MAX_STEPS = 50
MAX_SEARCH_LENGTH = 120


class RecipeIngredientSerializer(serializers.ModelSerializer):
    """An ingredient; its ``position`` is its place in the list.

    A request that gives an amount must give its unit, and the other way
    round. The name is checked here too, because a partial update makes
    every nested field optional.
    """

    class Meta:
        model = RecipeIngredient
        fields = ["position", "name", "catalog_product", "quantity", "unit"]
        read_only_fields = ["position"]

    def validate(self, attrs):
        if not attrs.get("name"):
            raise serializers.ValidationError({"name": "Вкажіть назву інгредієнта."})
        has_quantity = attrs.get("quantity") is not None
        has_unit = bool(attrs.get("unit"))
        if has_quantity and not has_unit:
            raise serializers.ValidationError({"unit": "Вкажіть одиницю виміру."})
        if has_unit and not has_quantity:
            raise serializers.ValidationError({"quantity": "Вкажіть кількість."})
        return attrs


class RecipeStepSerializer(serializers.ModelSerializer):
    class Meta:
        model = RecipeStep
        fields = ["position", "text"]
        read_only_fields = ["position"]

    def validate(self, attrs):
        # A partial update makes ``text`` optional, but a step is its text.
        if not attrs.get("text"):
            raise serializers.ValidationError({"text": "Опишіть крок."})
        return attrs


class RecipePhotoFieldsMixin(serializers.Serializer):
    """What the client needs to show or mark the photo of a recipe.

    ``photo_is_ai_generated`` is true for a picture the model made, so the
    app can label it. ``photo_status`` is empty, ``pending``, ``ready``,
    ``failed`` or ``limit_reached``; ``photo_message`` is the sentence to
    show for ``failed`` and ``limit_reached`` and empty otherwise.
    """

    photo_message = serializers.SerializerMethodField()

    def get_photo_message(self, recipe) -> str:
        return RECIPE_PHOTO_MESSAGES.get(recipe.photo_status, "")


class RecipeSerializer(RecipePhotoFieldsMixin, serializers.ModelSerializer):
    """A whole recipe as the client sees it."""

    ingredients = RecipeIngredientSerializer(many=True, read_only=True)
    steps = RecipeStepSerializer(many=True, read_only=True)

    class Meta:
        model = Recipe
        fields = [
            "id",
            "title",
            "description",
            "servings",
            "cook_time_minutes",
            "photo_url",
            "photo_is_ai_generated",
            "photo_status",
            "photo_message",
            "source",
            "ingredients",
            "steps",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class RecipeListSerializer(RecipePhotoFieldsMixin, serializers.ModelSerializer):
    """A recipe in a list: the card, without ingredients and steps."""

    class Meta:
        model = Recipe
        fields = [
            "id",
            "title",
            "servings",
            "cook_time_minutes",
            "photo_url",
            "photo_is_ai_generated",
            "photo_status",
            "photo_message",
            "source",
            "created_at",
        ]
        read_only_fields = fields


class RecipeWriteSerializer(serializers.ModelSerializer):
    """What a person sends to create or change a recipe.

    The order of ``ingredients`` and ``steps`` is the order of the recipe.
    When an update gives either list, it replaces the old one.
    """

    ingredients = RecipeIngredientSerializer(
        many=True, required=False, max_length=MAX_INGREDIENTS
    )
    steps = RecipeStepSerializer(many=True, required=False, max_length=MAX_STEPS)

    class Meta:
        model = Recipe
        fields = [
            "title",
            "description",
            "servings",
            "cook_time_minutes",
            "photo_url",
            "source",
            "ingredients",
            "steps",
        ]


class RecipeQuerySerializer(serializers.Serializer):
    """The optional filters of the list."""

    search = serializers.CharField(required=False, max_length=MAX_SEARCH_LENGTH)
    source = serializers.ChoiceField(choices=RecipeSource.choices, required=False)


class RecipeFromChefSerializer(serializers.Serializer):
    """Which Chef recipe to save: an answer's message and the recipe's number."""

    message = serializers.UUIDField()
    recipe_index = serializers.IntegerField(min_value=0)
