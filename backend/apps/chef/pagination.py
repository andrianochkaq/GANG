from rest_framework.pagination import CursorPagination


class ChefConversationCursorPagination(CursorPagination):
    """The newest conversations first, 20 to a page."""

    page_size = 20
    ordering = ("-created_at", "-id")
