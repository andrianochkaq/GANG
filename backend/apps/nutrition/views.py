"""The water API: the day's status, add a drink, take a drink back.

Everything is open to signed-in users and shows only their own data.
"""

from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.viewsets import GenericViewSet

from apps.accounts.serializers import ApiErrorSerializer
from apps.accounts.views.responses import build_validation_error_response

from .models import WaterLog
from .serializers import (
    WaterEntryCreateResponseSerializer,
    WaterEntryCreateSerializer,
    WaterEntrySerializer,
    WaterQuerySerializer,
    WaterStatusSerializer,
)
from .water import add_water, get_water_status, list_water_entries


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
