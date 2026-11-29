from django.urls import path
from rest_framework.routers import SimpleRouter

from .views import FoodLogViewSet, WaterEntryViewSet, WaterStatusView

router = SimpleRouter()
router.register("water/entries", WaterEntryViewSet, basename="water-entry")
router.register("food-logs", FoodLogViewSet, basename="food-log")

urlpatterns = [
    path("water/", WaterStatusView.as_view(), name="water-status"),
    *router.urls,
]
