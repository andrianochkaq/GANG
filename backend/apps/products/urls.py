from django.urls import path
from rest_framework.routers import SimpleRouter

from .views import BarcodeLookupView, FridgeItemViewSet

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
    *router.urls,
]
