"""Serializers of the water API."""

from rest_framework import serializers

from apps.products.models import (
    MAX_KCAL_PER_100G,
    MAX_NUTRIENT_GRAMS_PER_100G,
    CatalogProduct,
)
from apps.recipes.models import Recipe

from .models import (
    MAX_FOOD_AMOUNT_G,
    MAX_RECIPE_SERVINGS,
    MAX_WATER_ENTRY_ML,
    MIN_FOOD_AMOUNT_G,
    MIN_RECIPE_SERVINGS,
    FoodLog,
    FoodMeal,
    WaterLog,
)


class WaterEntrySerializer(serializers.ModelSerializer):
    """One drink as the client sees it."""

    class Meta:
        model = WaterLog
        fields = ["id", "amount_ml", "logged_at"]
        read_only_fields = fields


class WaterEntryCreateSerializer(serializers.Serializer):
    amount_ml = serializers.IntegerField(min_value=1, max_value=MAX_WATER_ENTRY_ML)


class WaterQuerySerializer(serializers.Serializer):
    """The optional day to show; today by default."""

    date = serializers.DateField(required=False)


class WaterStatusSerializer(serializers.Serializer):
    """A day's water.

    ``is_behind`` is true only for today, when the total is more than a
    glass under the pace that reaches the goal by the end of the active hours.
    """

    date = serializers.DateField()
    goal_ml = serializers.IntegerField()
    total_ml = serializers.IntegerField()
    expected_ml = serializers.IntegerField()
    is_goal_reached = serializers.BooleanField()
    is_behind = serializers.BooleanField()
    entries = WaterEntrySerializer(many=True)


class WaterEntryCreateResponseSerializer(serializers.Serializer):
    entry = WaterEntrySerializer()
    status = WaterStatusSerializer()


def _build_amount_field(**options):
    return serializers.DecimalField(max_digits=6, decimal_places=1, **options)


def _build_per_100g_field(maximum):
    return serializers.DecimalField(
        max_digits=4,
        decimal_places=1,
        min_value=0,
        max_value=maximum,
        required=False,
    )


class FoodLogSerializer(serializers.ModelSerializer):
    """A food entry as the client sees it."""

    class Meta:
        model = FoodLog
        fields = [
            "id",
            "day",
            "meal",
            "catalog_product",
            "recipe",
            "servings",
            "is_approximate",
            "name",
            "amount_g",
            "kcal",
            "protein_g",
            "fat_g",
            "carbs_g",
            "kcal_per_100g",
            "protein_per_100g",
            "fat_per_100g",
            "carbs_per_100g",
            "created_at",
        ]
        read_only_fields = fields


class FoodLogCreateSerializer(serializers.Serializer):
    """A food to add: a catalog product, a custom name, or a recipe.

    Give ``catalog_product``, ``name`` or ``recipe``, only one of them. A
    custom name needs ``kcal_per_100g``; protein, fat and carbs per 100 g
    are optional (0). A catalog product brings its own values, so none may
    be sent with it. A food needs ``amount_g``. A recipe (one of the
    user's own) needs ``servings`` instead, and brings its own values.
    """

    day = serializers.DateField(required=False)
    meal = serializers.ChoiceField(choices=FoodMeal.choices)
    amount_g = _build_amount_field(
        min_value=MIN_FOOD_AMOUNT_G, max_value=MAX_FOOD_AMOUNT_G, required=False
    )
    catalog_product = serializers.PrimaryKeyRelatedField(
        queryset=CatalogProduct.objects.all(),
        required=False,
    )
    recipe = serializers.PrimaryKeyRelatedField(
        queryset=Recipe.objects.none(),
        required=False,
    )
    servings = serializers.DecimalField(
        max_digits=4,
        decimal_places=1,
        min_value=MIN_RECIPE_SERVINGS,
        max_value=MAX_RECIPE_SERVINGS,
        required=False,
    )
    name = serializers.CharField(max_length=120, required=False)
    kcal_per_100g = _build_per_100g_field(MAX_KCAL_PER_100G)
    protein_per_100g = _build_per_100g_field(MAX_NUTRIENT_GRAMS_PER_100G)
    fat_per_100g = _build_per_100g_field(MAX_NUTRIENT_GRAMS_PER_100G)
    carbs_per_100g = _build_per_100g_field(MAX_NUTRIENT_GRAMS_PER_100G)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        request = self.context.get("request")
        if request is not None:
            self.fields["recipe"].queryset = Recipe.objects.filter(user=request.user)

    def validate(self, attrs):
        if "recipe" in attrs:
            return self._validate_recipe(attrs)
        if "servings" in attrs:
            raise serializers.ValidationError(
                {"servings": ["Порції вказують лише для рецепта."]}
            )
        if "amount_g" not in attrs:
            raise serializers.ValidationError(
                {"amount_g": ["Вкажіть кількість у грамах."]}
            )
        per_100g_names = (
            "kcal_per_100g",
            "protein_per_100g",
            "fat_per_100g",
            "carbs_per_100g",
        )
        has_product = "catalog_product" in attrs
        has_name = "name" in attrs
        errors = {}
        if has_product == has_name:
            message = "Вкажіть або продукт із каталогу, або власну назву."
            errors["catalog_product" if has_product else "name"] = [message]
        elif has_product:
            for field_name in per_100g_names:
                if field_name in attrs:
                    errors[field_name] = [
                        "Для продукту з каталогу значення беруться з каталогу."
                    ]
        elif "kcal_per_100g" not in attrs:
            errors["kcal_per_100g"] = ["Вкажіть калорійність на 100 г."]
        if errors:
            raise serializers.ValidationError(errors)
        return attrs


    def _validate_recipe(self, attrs):
        errors = {}
        if "catalog_product" in attrs or "name" in attrs:
            errors["recipe"] = [
                "Вкажіть або рецепт, або продукт із каталогу, або власну назву."
            ]
        if "servings" not in attrs:
            errors["servings"] = ["Вкажіть кількість порцій."]
        if "amount_g" in attrs:
            errors["amount_g"] = ["Для рецепта вкажіть порції, а не вагу."]
        for field_name in (
            "kcal_per_100g",
            "protein_per_100g",
            "fat_per_100g",
            "carbs_per_100g",
        ):
            if field_name in attrs:
                errors[field_name] = ["Для рецепта значення беруться з рецепта."]
        if errors:
            raise serializers.ValidationError(errors)
        return attrs


class FoodLogUpdateSerializer(serializers.Serializer):
    """Fields of an entry that can change; send only the ones that do."""

    day = serializers.DateField(required=False)
    meal = serializers.ChoiceField(choices=FoodMeal.choices, required=False)
    amount_g = _build_amount_field(
        min_value=MIN_FOOD_AMOUNT_G, max_value=MAX_FOOD_AMOUNT_G, required=False
    )


class FoodLogQuerySerializer(serializers.Serializer):
    """The day to show (today by default) and, for the list, one meal."""

    date = serializers.DateField(required=False)
    meal = serializers.ChoiceField(choices=FoodMeal.choices, required=False)


class FoodLogListSerializer(serializers.Serializer):
    date = serializers.DateField()
    entries = FoodLogSerializer(many=True)


def _build_total_field():
    return serializers.DecimalField(max_digits=9, decimal_places=1)


class FoodTotalsSerializer(serializers.Serializer):
    """Calories and grams of protein, fat and carbohydrates."""

    kcal = _build_total_field()
    protein_g = _build_total_field()
    fat_g = _build_total_field()
    carbs_g = _build_total_field()


class FoodGoalsSerializer(serializers.Serializer):
    """The goals of the profile; empty for a goal that is not set."""

    kcal = serializers.IntegerField(allow_null=True)
    protein_g = serializers.IntegerField(allow_null=True)
    fat_g = serializers.IntegerField(allow_null=True)
    carbs_g = serializers.IntegerField(allow_null=True)


class FoodRemainingSerializer(serializers.Serializer):
    """Goal minus total; negative when the goal is passed, empty without a goal."""

    kcal = serializers.DecimalField(max_digits=9, decimal_places=1, allow_null=True)
    protein_g = serializers.DecimalField(
        max_digits=9, decimal_places=1, allow_null=True
    )
    fat_g = serializers.DecimalField(max_digits=9, decimal_places=1, allow_null=True)
    carbs_g = serializers.DecimalField(max_digits=9, decimal_places=1, allow_null=True)


class FoodMealTotalsSerializer(serializers.Serializer):
    meal = serializers.ChoiceField(choices=FoodMeal.choices)
    totals = FoodTotalsSerializer()


class FoodSummarySerializer(serializers.Serializer):
    """A day's food against the goals; every meal is listed, even an empty one."""

    date = serializers.DateField()
    totals = FoodTotalsSerializer()
    goals = FoodGoalsSerializer()
    remaining = FoodRemainingSerializer()
    meals = FoodMealTotalsSerializer(many=True)
