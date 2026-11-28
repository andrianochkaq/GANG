from rest_framework.routers import SimpleRouter

from .views import ShoppingItemViewSet, ShoppingListViewSet

router = SimpleRouter()
router.register(
    r"fridges/(?P<fridge_id>[0-9a-fA-F-]{36})/shopping-lists",
    ShoppingListViewSet,
    basename="shopping-list",
)
router.register(
    r"fridges/(?P<fridge_id>[0-9a-fA-F-]{36})/shopping-lists"
    r"/(?P<list_id>[0-9a-fA-F-]{36})/items",
    ShoppingItemViewSet,
    basename="shopping-item",
)

urlpatterns = router.urls
