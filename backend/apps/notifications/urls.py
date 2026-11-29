from django.urls import path

from apps.notifications.views import (
    NotificationPreferenceView,
    PushSubscriptionView,
    VapidPublicKeyView,
)

urlpatterns = [
    path(
        "notifications/settings/",
        NotificationPreferenceView.as_view(),
        name="notification-settings",
    ),
    path(
        "notifications/push-subscriptions/",
        PushSubscriptionView.as_view(),
        name="push-subscriptions",
    ),
    path(
        "notifications/vapid-public-key/",
        VapidPublicKeyView.as_view(),
        name="vapid-public-key",
    ),
]
