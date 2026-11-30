from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from apps.accounts.views.deletion import (
    AccountDeletionCodeView,
    AccountDeletionView,
    AccountExportView,
)
from apps.accounts.views.linking import (
    EmailLinkCodeView,
    EmailLinkView,
    MergeView,
    PhoneLinkCodeView,
    PhoneLinkView,
    TelegramLinkStartView,
    TelegramLinkStatusView,
    TelegramLinkView,
)
from apps.accounts.views.profile import ProfileView
from apps.accounts.views.session import CurrentUserView
from core.views import HealthCheckView

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/", include("apps.accounts.urls")),
    path("api/", include("apps.fridges.urls")),
    path("api/", include("apps.products.urls")),
    path("api/", include("apps.chef.urls")),
    path("api/", include("apps.receipts.urls")),
    path("api/", include("apps.shopping.urls")),
    path("api/", include("apps.notifications.urls")),
    path("api/", include("apps.nutrition.urls")),
    path("api/", include("apps.recipes.urls")),
    path("api/me/", CurrentUserView.as_view(), name="me"),
    path("api/me/profile/", ProfileView.as_view(), name="me-profile"),
    path(
        "api/me/login-methods/email/code/",
        EmailLinkCodeView.as_view(),
        name="me-email-code",
    ),
    path(
        "api/me/login-methods/email/",
        EmailLinkView.as_view(),
        name="me-email",
    ),
    path(
        "api/me/login-methods/phone/code/",
        PhoneLinkCodeView.as_view(),
        name="me-phone-code",
    ),
    path(
        "api/me/login-methods/phone/",
        PhoneLinkView.as_view(),
        name="me-phone",
    ),
    path(
        "api/me/login-methods/telegram/start/",
        TelegramLinkStartView.as_view(),
        name="me-telegram-start",
    ),
    path(
        "api/me/login-methods/telegram/status/<str:token>/",
        TelegramLinkStatusView.as_view(),
        name="me-telegram-status",
    ),
    path(
        "api/me/login-methods/telegram/",
        TelegramLinkView.as_view(),
        name="me-telegram",
    ),
    path("api/me/merge/", MergeView.as_view(), name="me-merge"),
    path("api/me/export/", AccountExportView.as_view(), name="me-export"),
    path(
        "api/me/deletion/code/",
        AccountDeletionCodeView.as_view(),
        name="me-deletion-code",
    ),
    path("api/me/deletion/", AccountDeletionView.as_view(), name="me-deletion"),
    path("api/health/", HealthCheckView.as_view(), name="health"),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path(
        "api/docs/",
        SpectacularSwaggerView.as_view(url_name="schema"),
        name="docs",
    ),
]
