from rest_framework.routers import SimpleRouter

from .views import ChefConversationViewSet, ChefRecipeViewViewSet

router = SimpleRouter()
router.register(
    "chef/conversations",
    ChefConversationViewSet,
    basename="chef-conversation",
)
router.register(
    "chef/recipe-views",
    ChefRecipeViewViewSet,
    basename="chef-recipe-view",
)

urlpatterns = router.urls
