from rest_framework.routers import SimpleRouter

from .views import ChefConversationViewSet

router = SimpleRouter()
router.register(
    "chef/conversations",
    ChefConversationViewSet,
    basename="chef-conversation",
)

urlpatterns = router.urls
