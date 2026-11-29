from rest_framework.pagination import CursorPagination


class RecipeCursorPagination(CursorPagination):
    """The newest recipes first, 20 to a page."""

    page_size = 20
    ordering = ("-created_at", "-id")
