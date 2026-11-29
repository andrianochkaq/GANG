"""The water and food APIs.

Water: the day's status, add a drink, take a drink back.
Food: the entries of a day and meal, add, change and remove an entry, and
the day's summary against the goals.

Everything is open to signed-in users and shows only their own data.
"""

from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.viewsets import GenericViewSet

from apps.accounts.serializers import ApiErrorSerializer
from apps.accounts.views.responses import build_validation_error_response

from .food import (
    RecipeEntryAmountError,
    RecipeNutritionUnknownError,
    add_food_entry,
    add_recipe_food_entry,
    list_food_entries,
    summarize_food_day,
    update_food_entry,
)
from .models import FoodLog, FoodMeal, WaterLog
from .serializers import (
    FoodLogCreateSerializer,
    FoodLogListSerializer,
    FoodLogQuerySerializer,
    FoodLogSerializer,
    FoodLogUpdateSerializer,
    FoodSummarySerializer,
    WaterEntryCreateResponseSerializer,
    WaterEntryCreateSerializer,
    WaterEntrySerializer,
    WaterQuerySerializer,
    WaterStatusSerializer,
)
from .water import add_water, get_local_date, get_water_status, list_water_entries


class WaterStatusView(APIView):
    """``GET /api/water/``: the total, the goal and the drinks of a day."""

    @extend_schema(
        parameters=[
            OpenApiParameter("date", str, description="Day, YYYY-MM-DD; default today"),
        ],
        responses={200: WaterStatusSerializer, 400: ApiErrorSerializer},
        summary="Water of a day: total against the goal, and the drinks",
    )
    def get(self, request):
        query = WaterQuerySerializer(data=request.query_params)
        if not query.is_valid():
            return build_validation_error_response(query)
        return Response(
            build_status_data(request.user, query.validated_data.get("date"))
        )


class WaterEntryViewSet(GenericViewSet):
    serializer_class = WaterEntrySerializer
    lookup_url_kwarg = "entry_id"
    lookup_value_regex = "[0-9a-fA-F-]{36}"
    http_method_names = ["post", "delete", "head", "options"]

    def get_queryset(self):
        return WaterLog.objects.filter(user=self.request.user)

    @extend_schema(
        request=WaterEntryCreateSerializer,
        responses={201: WaterEntryCreateResponseSerializer, 400: ApiErrorSerializer},
        summary="Add a drink; returns it with today's status",
    )
    def create(self, request):
        serializer = WaterEntryCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        entry = add_water(request.user, serializer.validated_data["amount_ml"])
        data = {
            "entry": WaterEntrySerializer(entry).data,
            "status": build_status_data(request.user, None),
        }
        return Response(data, status=status.HTTP_201_CREATED)

    @extend_schema(
        responses={204: None, 404: ApiErrorSerializer},
        summary="Take a drink back (undo)",
    )
    def destroy(self, request, entry_id):
        self.get_object().delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


def build_status_data(user, day):
    water_status = get_water_status(user, day)
    entries = list_water_entries(user, water_status.day)
    return {
        "date": water_status.day,
        "goal_ml": water_status.goal_ml,
        "total_ml": water_status.total_ml,
        "expected_ml": water_status.expected_ml,
        "is_goal_reached": water_status.is_goal_reached,
        "is_behind": water_status.is_behind,
        "entries": WaterEntrySerializer(entries, many=True).data,
    }


class FoodLogViewSet(GenericViewSet):
    """``/api/food-logs/``: the food of a day, by meal. Only the owner sees it."""

    serializer_class = FoodLogSerializer
    lookup_url_kwarg = "entry_id"
    lookup_value_regex = "[0-9a-fA-F-]{36}"
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        return FoodLog.objects.filter(user=self.request.user)

    @extend_schema(
        parameters=[
            OpenApiParameter("date", str, description="Day, YYYY-MM-DD; default today"),
            OpenApiParameter(
                "meal", str, enum=[meal.value for meal in FoodMeal], description="Meal"
            ),
        ],
        responses={200: FoodLogListSerializer, 400: ApiErrorSerializer},
        summary="The food entries of a day, optionally of one meal",
    )
    def list(self, request):
        query = FoodLogQuerySerializer(data=request.query_params)
        if not query.is_valid():
            return build_validation_error_response(query)
        day = query.validated_data.get("date") or _get_today()
        entries = list_food_entries(request.user, day, query.validated_data.get("meal"))
        data = {"date": day, "entries": entries}
        return Response(FoodLogListSerializer(data).data)

    @extend_schema(
        request=FoodLogCreateSerializer,
        responses={201: FoodLogSerializer, 400: ApiErrorSerializer},
        summary="Add food from the catalog, a custom name or a recipe",
    )
    def create(self, request):
        serializer = FoodLogCreateSerializer(
            data=request.data, context={"request": request}
        )
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        data = serializer.validated_data
        if "recipe" in data:
            try:
                entry = add_recipe_food_entry(request.user, **data)
            except RecipeNutritionUnknownError:
                raise ValidationError(
                    {"recipe": ["У рецепті немає інгредієнтів із каталогу."]}
                ) from None
        else:
            entry = add_food_entry(request.user, **data)
        return Response(FoodLogSerializer(entry).data, status=status.HTTP_201_CREATED)

    @extend_schema(
        responses={200: FoodLogSerializer, 404: ApiErrorSerializer},
        summary="Show one entry",
    )
    def retrieve(self, request, entry_id):
        return Response(FoodLogSerializer(self.get_object()).data)

    @extend_schema(
        request=FoodLogUpdateSerializer,
        responses={
            200: FoodLogSerializer,
            400: ApiErrorSerializer,
            404: ApiErrorSerializer,
        },
        summary="Change the meal, day or amount; nutrition is worked out again",
    )
    def partial_update(self, request, entry_id):
        entry = self.get_object()
        serializer = FoodLogUpdateSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        try:
            updated = update_food_entry(entry, **serializer.validated_data)
        except RecipeEntryAmountError:
            raise ValidationError(
                {"amount_g": ["Для рецепта вага залежить від порцій."]}
            ) from None
        return Response(FoodLogSerializer(updated).data)

    @extend_schema(
        responses={204: None, 404: ApiErrorSerializer},
        summary="Remove an entry",
    )
    def destroy(self, request, entry_id):
        self.get_object().delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @extend_schema(
        parameters=[
            OpenApiParameter("date", str, description="Day, YYYY-MM-DD; default today"),
        ],
        responses={200: FoodSummarySerializer, 400: ApiErrorSerializer},
        summary="Totals of a day against the goals, and per meal",
    )
    @action(detail=False, methods=["get"], url_path="summary")
    def summary(self, request):
        query = FoodLogQuerySerializer(data=request.query_params)
        if not query.is_valid():
            return build_validation_error_response(query)
        found = summarize_food_day(request.user, query.validated_data.get("date"))
        data = {
            "date": found.day,
            "totals": vars(found.totals),
            "goals": vars(found.goals),
            "remaining": found.remaining,
            "meals": [
                {"meal": meal, "totals": vars(totals)}
                for meal, totals in found.meals.items()
            ],
        }
        return Response(FoodSummarySerializer(data).data)


def _get_today():
    return get_local_date(timezone.now())
