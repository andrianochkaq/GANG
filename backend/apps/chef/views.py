"""The AI Chef API: conversations and their messages.

Everything lives under ``/api/chef/conversations/``. A conversation is
seen only by the user who started it, and only while that user is an
active member of its fridge; anybody else gets 404.
"""

from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.viewsets import GenericViewSet

from apps.accounts.serializers import ApiErrorSerializer
from apps.accounts.views.responses import (
    build_error_response,
    build_validation_error_response,
)
from apps.fridges.models import Fridge

from .models import ChefConversation
from .pagination import ChefConversationCursorPagination
from .serializers import (
    ChefConversationCreateSerializer,
    ChefConversationListSerializer,
    ChefConversationQuerySerializer,
    ChefConversationSerializer,
    ChefMessageCreateSerializer,
    ChefMessagePairSerializer,
    ChefMessageSerializer,
)
from .services.conversations import (
    FridgeNotFoundError,
    send_message,
    start_conversation,
)
from .services.replies import ChefUnavailableError
from .throttles import ChefMessageThrottle


class ChefConversationViewSet(GenericViewSet):
    serializer_class = ChefConversationSerializer
    pagination_class = ChefConversationCursorPagination
    lookup_url_kwarg = "conversation_id"
    lookup_value_regex = "[0-9a-fA-F-]{36}"
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        user = self.request.user
        conversations = ChefConversation.objects.filter(
            user=user,
            fridge__in=Fridge.objects.visible_to(user),
        )
        return conversations.select_related("fridge")

    @extend_schema(
        parameters=[OpenApiParameter("fridge", str, description="Fridge id")],
        responses={200: ChefConversationListSerializer(many=True)},
        summary="List my conversations, the newest first",
    )
    def list(self, request):
        query = ChefConversationQuerySerializer(data=request.query_params)
        if not query.is_valid():
            return build_validation_error_response(query)
        conversations = self.get_queryset()
        fridge_id = query.validated_data.get("fridge")
        if fridge_id is not None:
            conversations = conversations.filter(fridge_id=fridge_id)
        page = self.paginate_queryset(conversations)
        serializer = ChefConversationListSerializer(page, many=True)
        return self.get_paginated_response(serializer.data)

    @extend_schema(
        request=ChefConversationCreateSerializer,
        responses={
            201: ChefConversationSerializer,
            400: ApiErrorSerializer,
            404: ApiErrorSerializer,
        },
        summary="Start a conversation; it begins with the fixed greeting",
    )
    def create(self, request):
        serializer = ChefConversationCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        try:
            conversation = start_conversation(
                request.user, serializer.validated_data["fridge"]
            )
        except FridgeNotFoundError:
            return build_error_response(
                "fridge_not_found",
                "Холодильник не знайдено.",
                status.HTTP_404_NOT_FOUND,
            )
        data = ChefConversationSerializer(conversation).data
        return Response(data, status=status.HTTP_201_CREATED)

    @extend_schema(
        responses={200: ChefConversationSerializer, 404: ApiErrorSerializer},
        summary="Show a conversation with its whole history",
    )
    def retrieve(self, request, conversation_id):
        return Response(ChefConversationSerializer(self.get_object()).data)

    @extend_schema(
        request=ChefMessageCreateSerializer,
        responses={
            201: ChefMessagePairSerializer,
            400: ApiErrorSerializer,
            404: ApiErrorSerializer,
            429: ApiErrorSerializer,
            503: ApiErrorSerializer,
        },
        summary="Say something; returns it with the Chef's answer (30 an hour)",
    )
    @action(
        detail=True,
        methods=["post"],
        url_path="messages",
        throttle_classes=[ChefMessageThrottle],
    )
    def messages(self, request, conversation_id):
        conversation = self.get_object()
        serializer = ChefMessageCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        try:
            sent = send_message(conversation, serializer.validated_data["text"])
        except ChefUnavailableError:
            return build_error_response(
                "chef_unavailable",
                "AI-кухар зараз недоступний. Спробуйте ще раз трохи згодом.",
                status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        data = {
            "user_message": ChefMessageSerializer(sent.user_message).data,
            "assistant_message": ChefMessageSerializer(sent.assistant_message).data,
        }
        return Response(data, status=status.HTTP_201_CREATED)
