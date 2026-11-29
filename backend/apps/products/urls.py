from django.urls import path
from rest_framework.routers import SimpleRouter

from .views import (
    BarcodeLookupView,
    FridgeActivityView,
    FridgeItemViewSet,
    WriteOffUndoView,
    WriteOffView,
)

router = SimpleRouter()
router.register(
    r"fridges/(?P<fridge_id>[0-9a-fA-F-]{36})/items",
    FridgeItemViewSet,
    basename="fridge-item",
)

urlpatterns = [
    path(
        "products/barcodes/<str:barcode>/",
        BarcodeLookupView.as_view(),
        name="product-barcode",
    ),
    path(
        "fridges/<uuid:fridge_id>/activity/",
        FridgeActivityView.as_view(),
        name="fridge-activity",
    ),
    path(
        "fridges/<uuid:fridge_id>/write-off/",
        WriteOffView.as_view(),
        name="write-off",
    ),
    path(
        "fridges/<uuid:fridge_id>/write-off/<uuid:write_off_id>/undo/",
        WriteOffUndoView.as_view(),
        name="write-off-undo",
    ),
    *router.urls,
]
