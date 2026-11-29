"""Notification settings and browser push subscriptions.

Everything is the signed-in user's own. Web push and Telegram are turned
on and off in ``/api/notifications/settings/``; a browser registers itself
in ``/api/notifications/push-subscriptions/``.
"""

from django.conf import settings
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.generics import RetrieveUpdateAPIView
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.serializers import ApiErrorSerializer
from apps.accounts.views.responses import (
    build_error_response,
    build_validation_error_response,
)
from apps.notifications.models import NotificationPreference, PushSubscription
from apps.notifications.serializers import (
    NotificationPreferenceSerializer,
    PushSubscriptionCreateSerializer,
    PushSubscriptionDeleteSerializer,
    VapidPublicKeySerializer,
)


class NotificationPreferenceView(RetrieveUpdateAPIView):
    serializer_class = NotificationPreferenceSerializer
    # PUT would force every field; the app only sends the changed ones.
    http_method_names = ["get", "patch", "head", "options"]

    def get_object(self):
        preferences = NotificationPreference.objects.select_related("user")
        preference, _ = preferences.get_or_create(user=self.request.user)
        return preference

    @extend_schema(
        responses=NotificationPreferenceSerializer,
        summary="Read which channels are on; made on the first read, both off",
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        request=NotificationPreferenceSerializer,
        responses={200: NotificationPreferenceSerializer, 400: ApiErrorSerializer},
        summary="Turn web push and Telegram on or off",
    )
    def patch(self, request, *args, **kwargs):
        serializer = self.get_serializer(
            self.get_object(),
            data=request.data,
            partial=True,
        )
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        serializer.save()
        return Response(serializer.data)


class PushSubscriptionView(APIView):
    """``POST`` registers this browser, ``DELETE`` forgets it."""

    @extend_schema(
        request=PushSubscriptionCreateSerializer,
        responses={
            200: PushSubscriptionCreateSerializer,
            201: PushSubscriptionCreateSerializer,
            400: ApiErrorSerializer,
        },
        summary="Save this browser's push subscription",
    )
    def post(self, request):
        serializer = PushSubscriptionCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        data = serializer.validated_data
        # The same browser may sign in as someone else: it goes to them.
        _, is_created = PushSubscription.objects.update_or_create(
            endpoint=data["endpoint"],
            defaults={
                "user": request.user,
                "p256dh_key": data["keys"]["p256dh"],
                "auth_key": data["keys"]["auth"],
            },
        )
        status_code = status.HTTP_201_CREATED if is_created else status.HTTP_200_OK
        return Response({"endpoint": data["endpoint"]}, status=status_code)

    @extend_schema(
        request=PushSubscriptionDeleteSerializer,
        responses={204: None, 400: ApiErrorSerializer},
        summary="Forget this browser's push subscription",
    )
    def delete(self, request):
        serializer = PushSubscriptionDeleteSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        PushSubscription.objects.filter(
            user=request.user,
            endpoint=serializer.validated_data["endpoint"],
        ).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class VapidPublicKeyView(APIView):
    """The public VAPID key; a browser needs it to subscribe."""

    @extend_schema(
        responses={
            200: VapidPublicKeySerializer,
            404: ApiErrorSerializer,
        },
        summary="The public key for web push subscriptions",
    )
    def get(self, request):
        if not settings.VAPID_PUBLIC_KEY:
            return build_error_response(
                "push_not_configured",
                "Push-сповіщення ще не налаштовані.",
                status.HTTP_404_NOT_FOUND,
            )
        return Response({"public_key": settings.VAPID_PUBLIC_KEY})
