"""The recipes API: ``/api/recipes/``.

Recipes belong to the person, not to a fridge. Everything here is open to
signed-in users and shows only their own recipes; somebody else's recipe
is 404.
"""

from django.db.models import Exists, OuterRef, Prefetch, Q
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

from .models import (
    RECIPE_PHOTO_MESSAGES,
    Recipe,
    RecipeIngredient,
    RecipePhotoStatus,
    RecipeSource,
)
from .pagination import RecipeCursorPagination
from .serializers import (
    RecipeFromChefSerializer,
    RecipeListSerializer,
    RecipeQuerySerializer,
    RecipeSerializer,
    RecipeWriteSerializer,
)
from .services import (
    ChefRecipeNotFoundError,
    RecipeHasPhotoError,
    create_recipe,
    request_recipe_photo,
    save_chef_recipe,
    update_recipe,
)


def _prefetch_ingredients():
    """The ingredients with their catalog products, read in one query.

    The serializers count calories from them, so each recipe of a page needs
    no query of its own.
    """
    return Prefetch(
        "ingredients",
        queryset=RecipeIngredient.objects.select_related("catalog_product"),
    )


class RecipeViewSet(GenericViewSet):
    serializer_class = RecipeSerializer
    pagination_class = RecipeCursorPagination
    lookup_url_kwarg = "recipe_id"
    lookup_value_regex = "[0-9a-fA-F-]{36}"
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        return Recipe.objects.filter(user=self.request.user)

    @extend_schema(
        parameters=[
            OpenApiParameter(
                "search",
                str,
                description="Part of the title or of an ingredient name",
            ),
            OpenApiParameter(
                "source",
                str,
                enum=[source.value for source in RecipeSource],
                description="Who wrote the recipe",
            ),
        ],
        responses={200: RecipeListSerializer(many=True), 400: ApiErrorSerializer},
        summary="My recipes, the newest first; search and filter by source",
    )
    def list(self, request):
        query = RecipeQuerySerializer(data=request.query_params)
        if not query.is_valid():
            return build_validation_error_response(query)
        recipes = self.get_queryset().prefetch_related(_prefetch_ingredients())
        search = query.validated_data.get("search", "").strip()
        if search:
            has_ingredient = RecipeIngredient.objects.filter(
                recipe=OuterRef("pk"),
                name__icontains=search,
            )
            recipes = recipes.filter(
                Q(title__icontains=search) | Q(Exists(has_ingredient))
            )
        source = query.validated_data.get("source")
        if source is not None:
            recipes = recipes.filter(source=source)
        page = self.paginate_queryset(recipes)
        return self.get_paginated_response(RecipeListSerializer(page, many=True).data)

    @extend_schema(
        request=RecipeWriteSerializer,
        responses={201: RecipeSerializer, 400: ApiErrorSerializer},
        summary="Save a recipe with its ingredients and steps",
    )
    def create(self, request):
        serializer = RecipeWriteSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        recipe = create_recipe(request.user, **serializer.validated_data)
        return Response(
            self._build_data(recipe.pk),
            status=status.HTTP_201_CREATED,
        )

    @extend_schema(
        request=RecipeFromChefSerializer,
        responses={
            200: RecipeSerializer,
            201: RecipeSerializer,
            400: ApiErrorSerializer,
            404: ApiErrorSerializer,
        },
        summary="Save a recipe of the AI Chef; saving it again returns the first copy",
    )
    @action(detail=False, methods=["post"], url_path="from-chef")
    def from_chef(self, request):
        serializer = RecipeFromChefSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        try:
            recipe, is_new = save_chef_recipe(
                request.user,
                serializer.validated_data["message"],
                serializer.validated_data["recipe_index"],
            )
        except ChefRecipeNotFoundError:
            return build_error_response(
                "recipe_not_found",
                "Рецепт не знайдено.",
                status.HTTP_404_NOT_FOUND,
            )
        if is_new:
            # The photo comes later; a limit or a missing provider only
            # leaves the recipe without it (see ``photo_status``).
            request_recipe_photo(recipe)
        return Response(
            self._build_data(recipe.pk),
            status=status.HTTP_201_CREATED if is_new else status.HTTP_200_OK,
        )

    @extend_schema(
        request=None,
        responses={
            202: RecipeSerializer,
            400: ApiErrorSerializer,
            404: ApiErrorSerializer,
            429: ApiErrorSerializer,
            503: ApiErrorSerializer,
        },
        summary="Ask for an AI photo of a recipe that has none",
    )
    @action(detail=True, methods=["post"], url_path="generate-photo")
    def generate_photo(self, request, recipe_id):
        recipe = self.get_object()
        try:
            photo_status = request_recipe_photo(recipe)
        except RecipeHasPhotoError:
            return build_error_response(
                "recipe_has_photo",
                "У рецепта вже є фото.",
                status.HTTP_400_BAD_REQUEST,
            )
        if photo_status == RecipePhotoStatus.LIMIT_REACHED:
            return build_error_response(
                "photo_limit_reached",
                RECIPE_PHOTO_MESSAGES[RecipePhotoStatus.LIMIT_REACHED],
                status.HTTP_429_TOO_MANY_REQUESTS,
            )
        if not photo_status:
            return build_error_response(
                "photo_unavailable",
                "Створення фото поки що недоступне.",
                status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response(self._build_data(recipe.pk), status=status.HTTP_202_ACCEPTED)

    @extend_schema(
        responses={200: RecipeSerializer, 404: ApiErrorSerializer},
        summary="Show a recipe with its ingredients and steps",
    )
    def retrieve(self, request, recipe_id):
        return Response(self._build_data(self.get_object().pk))

    @extend_schema(
        request=RecipeWriteSerializer,
        responses={
            200: RecipeSerializer,
            400: ApiErrorSerializer,
            404: ApiErrorSerializer,
        },
        summary="Change a recipe; ingredients or steps that are sent replace the old",
    )
    def partial_update(self, request, recipe_id):
        recipe = self.get_object()
        serializer = RecipeWriteSerializer(data=request.data, partial=True)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        update_recipe(recipe, **serializer.validated_data)
        return Response(self._build_data(recipe.pk))

    @extend_schema(
        responses={204: None, 404: ApiErrorSerializer},
        summary="Delete a recipe",
    )
    def destroy(self, request, recipe_id):
        self.get_object().delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    def _build_data(self, recipe_id):
        recipe = (
            self.get_queryset()
            .prefetch_related(_prefetch_ingredients(), "steps")
            .get(pk=recipe_id)
        )
        return RecipeSerializer(recipe).data
