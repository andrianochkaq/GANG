"""The shopping lists API.

Lists live under ``/api/fridges/<fridge_id>/shopping-lists/`` and their
items under ``.../shopping-lists/<list_id>/items/``. Only the active
members of the fridge may use them; anybody else gets 404
(``IsFridgeMember``), and all members see the same lists. The rules are in
``services/lists.py`` and ``services/items.py``.
"""

from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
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
from apps.fridges.permissions import IsFridgeMember
from apps.products.serializers import FridgeItemSerializer
from apps.products.services.stock import CategoryRequiredError

from .models import ShoppingItem, ShoppingList
from .serializers import (
    ShoppingItemCreateSerializer,
    ShoppingItemReorderResponseSerializer,
    ShoppingItemReorderSerializer,
    ShoppingItemSerializer,
    ShoppingItemUpdateSerializer,
    ShoppingListCreateSerializer,
    ShoppingListDetailSerializer,
    ShoppingListSerializer,
    ShoppingListUpdateSerializer,
    ShoppingMoveResponseSerializer,
)
from .services.items import (
    InvalidOrderError,
    NothingBoughtError,
    ShoppingItemNotFoundError,
    add_shopping_item,
    delete_shopping_item,
    move_bought_to_fridge,
    reorder_shopping_items,
    update_shopping_item,
)
from .services.lists import (
    ListArchivedError,
    SourceListNotFoundError,
    annotate_list_summary,
    create_list,
    update_list,
)


class ShoppingListViewSet(GenericViewSet):
    permission_classes = [IsFridgeMember]
    serializer_class = ShoppingListSerializer
    pagination_class = None
    lookup_url_kwarg = "list_id"
    lookup_value_regex = "[0-9a-fA-F-]{36}"
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        lists = ShoppingList.objects.select_related("fridge")
        lists = lists.filter(fridge_id=self.kwargs["fridge_id"])
        return annotate_list_summary(lists)

    @extend_schema(
        responses={200: ShoppingListSerializer(many=True)},
        summary="List the shopping lists of a fridge",
    )
    def list(self, request, fridge_id):
        serializer = ShoppingListSerializer(self.get_queryset(), many=True)
        return Response(serializer.data)

    @extend_schema(
        responses={200: ShoppingListDetailSerializer, 404: ApiErrorSerializer},
        summary="Show one list with its items",
    )
    def retrieve(self, request, fridge_id, list_id):
        return Response(_serialize_list_detail(self.get_object()))

    @extend_schema(
        request=ShoppingListCreateSerializer,
        responses={201: ShoppingListDetailSerializer, 400: ApiErrorSerializer},
        summary="Create a list: empty, from Use First, or a copy of another",
    )
    def create(self, request, fridge_id):
        serializer = ShoppingListCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        data = serializer.validated_data
        try:
            shopping_list = create_list(
                Fridge.objects.get(pk=fridge_id),
                request.user,
                data["name"],
                start=data["start"],
                copy_from=data.get("copy_from"),
            )
        except SourceListNotFoundError:
            return build_error_response(
                "source_list_not_found",
                "Список, який треба скопіювати, не знайдено.",
                status.HTTP_400_BAD_REQUEST,
            )
        created_list = self.get_queryset().get(pk=shopping_list.pk)
        return Response(
            _serialize_list_detail(created_list), status=status.HTTP_201_CREATED
        )

    @extend_schema(
        request=ShoppingListUpdateSerializer,
        responses={
            200: ShoppingListDetailSerializer,
            400: ApiErrorSerializer,
            404: ApiErrorSerializer,
        },
        summary="Rename a list, archive it, or bring it back",
    )
    def partial_update(self, request, fridge_id, list_id):
        shopping_list = self.get_object()
        serializer = ShoppingListUpdateSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        update_list(shopping_list, **serializer.validated_data)
        return Response(_serialize_list_detail(self.get_queryset().get(pk=list_id)))

    @extend_schema(
        request=None,
        responses={
            200: ShoppingMoveResponseSerializer,
            400: ApiErrorSerializer,
            404: ApiErrorSerializer,
            409: ApiErrorSerializer,
        },
        summary="Move the bought items into the fridge",
    )
    @action(detail=True, methods=["post"], url_path="move-bought")
    def move_bought(self, request, fridge_id, list_id):
        shopping_list = self.get_object()
        try:
            added = move_bought_to_fridge(shopping_list, request.user)
        except NothingBoughtError:
            return build_error_response(
                "nothing_bought",
                "Спершу відзначте куплені продукти.",
                status.HTTP_400_BAD_REQUEST,
            )
        except ListArchivedError:
            return _build_list_archived_response()
        except CategoryRequiredError:
            return build_error_response(
                "category_required",
                "Не вдалося визначити категорію продукту.",
                status.HTTP_400_BAD_REQUEST,
            )
        items = [entry.item for entry in added]
        return Response({"items": FridgeItemSerializer(items, many=True).data})


class ShoppingItemViewSet(GenericViewSet):
    permission_classes = [IsFridgeMember]
    serializer_class = ShoppingItemSerializer
    pagination_class = None
    lookup_url_kwarg = "item_id"
    lookup_value_regex = "[0-9a-fA-F-]{36}"
    http_method_names = ["post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        return ShoppingItem.objects.select_related("shopping_list").filter(
            shopping_list_id=self.kwargs["list_id"],
            shopping_list__fridge_id=self.kwargs["fridge_id"],
        )

    @extend_schema(
        request=ShoppingItemCreateSerializer,
        responses={
            201: ShoppingItemSerializer,
            400: ApiErrorSerializer,
            404: ApiErrorSerializer,
            409: ApiErrorSerializer,
        },
        summary="Add an item to the end of a list",
    )
    def create(self, request, fridge_id, list_id):
        shopping_list = self._get_list(fridge_id, list_id)
        serializer = ShoppingItemCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        try:
            item = add_shopping_item(shopping_list, **serializer.validated_data)
        except ListArchivedError:
            return _build_list_archived_response()
        return Response(
            ShoppingItemSerializer(item).data, status=status.HTTP_201_CREATED
        )

    @extend_schema(
        request=ShoppingItemUpdateSerializer,
        responses={
            200: ShoppingItemSerializer,
            400: ApiErrorSerializer,
            404: ApiErrorSerializer,
            409: ApiErrorSerializer,
        },
        summary="Change an item or tick it off",
    )
    def partial_update(self, request, fridge_id, list_id, item_id):
        item = self._get_item(item_id)
        serializer = ShoppingItemUpdateSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        try:
            updated_item = update_shopping_item(
                item, request.user, **serializer.validated_data
            )
        except ListArchivedError:
            return _build_list_archived_response()
        except ShoppingItemNotFoundError:
            return _build_item_not_found_response()
        return Response(ShoppingItemSerializer(updated_item).data)

    @extend_schema(
        responses={204: None, 404: ApiErrorSerializer, 409: ApiErrorSerializer},
        summary="Remove an item from a list",
    )
    def destroy(self, request, fridge_id, list_id, item_id):
        item = self._get_item(item_id)
        try:
            delete_shopping_item(item)
        except ListArchivedError:
            return _build_list_archived_response()
        except ShoppingItemNotFoundError:
            return _build_item_not_found_response()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @extend_schema(
        request=ShoppingItemReorderSerializer,
        responses={
            200: ShoppingItemReorderResponseSerializer,
            400: ApiErrorSerializer,
            404: ApiErrorSerializer,
            409: ApiErrorSerializer,
        },
        summary="Put the items in a new order",
    )
    @action(detail=False, methods=["post"], url_path="reorder")
    def reorder(self, request, fridge_id, list_id):
        shopping_list = self._get_list(fridge_id, list_id)
        serializer = ShoppingItemReorderSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        try:
            items = reorder_shopping_items(
                shopping_list, serializer.validated_data["item_ids"]
            )
        except ListArchivedError:
            return _build_list_archived_response()
        except InvalidOrderError:
            return build_error_response(
                "invalid_order",
                "Назвіть усі продукти списку по одному разу.",
                status.HTTP_400_BAD_REQUEST,
            )
        return Response({"items": ShoppingItemSerializer(items, many=True).data})

    def _get_list(self, fridge_id, list_id):
        # IsFridgeMember has checked the fridge; the list must be in it.
        return get_object_or_404(ShoppingList, pk=list_id, fridge_id=fridge_id)

    def _get_item(self, item_id):
        # IsFridgeMember has checked the fridge; the queryset keeps the list.
        return get_object_or_404(self.get_queryset(), pk=item_id)


def _serialize_list_detail(shopping_list):
    return ShoppingListDetailSerializer(shopping_list).data


def _build_list_archived_response():
    return build_error_response(
        "list_archived",
        "Список в архіві, тому його не можна змінити.",
        status.HTTP_409_CONFLICT,
    )


def _build_item_not_found_response():
    return build_error_response(
        "item_not_found",
        "Цього продукту вже немає в списку.",
        status.HTTP_404_NOT_FOUND,
    )
