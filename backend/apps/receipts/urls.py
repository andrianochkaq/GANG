from rest_framework.routers import SimpleRouter

from .views import ReceiptViewSet

router = SimpleRouter()
router.register(
    r"fridges/(?P<fridge_id>[0-9a-fA-F-]{36})/receipts",
    ReceiptViewSet,
    basename="fridge-receipt",
)

urlpatterns = router.urls
