"""Serializers of the notifications API."""

from rest_framework import serializers

from apps.notifications.models import NotificationPreference
from apps.notifications.services import is_telegram_available, is_web_push_configured

TELEGRAM_NOT_LINKED_TEXT = (
    "Щоб увімкнути Telegram, спершу прив’яжіть акаунт Telegram: "
    "увійдіть через бота FreeCook."
)
MAX_ENDPOINT_LENGTH = 2000
MAX_KEY_LENGTH = 255


class NotificationPreferenceSerializer(serializers.ModelSerializer):
    """The channels a user wants, and whether each can work."""

    is_telegram_available = serializers.SerializerMethodField()
    is_web_push_configured = serializers.SerializerMethodField()
    has_push_subscription = serializers.SerializerMethodField()

    class Meta:
        model = NotificationPreference
        fields = [
            "is_web_push_enabled",
            "is_telegram_enabled",
            "is_telegram_available",
            "is_web_push_configured",
            "has_push_subscription",
        ]
        read_only_fields = [
            "is_telegram_available",
            "is_web_push_configured",
            "has_push_subscription",
        ]

    def get_is_telegram_available(self, preference):
        return is_telegram_available(preference.user)

    def get_is_web_push_configured(self, preference):
        return is_web_push_configured()

    def get_has_push_subscription(self, preference):
        return preference.user.push_subscriptions.exists()

    def validate(self, attrs):
        wants_telegram = attrs.get("is_telegram_enabled", False)
        if wants_telegram and not is_telegram_available(self.instance.user):
            raise serializers.ValidationError(
                {"is_telegram_enabled": [TELEGRAM_NOT_LINKED_TEXT]}
            )
        return attrs


class PushKeysSerializer(serializers.Serializer):
    """The two keys of a browser's push subscription."""

    p256dh = serializers.CharField(max_length=MAX_KEY_LENGTH)
    auth = serializers.CharField(max_length=MAX_KEY_LENGTH)


class PushSubscriptionCreateSerializer(serializers.Serializer):
    """A browser's ``PushSubscription`` as ``subscription.toJSON()`` gives it."""

    endpoint = serializers.URLField(max_length=MAX_ENDPOINT_LENGTH)
    keys = PushKeysSerializer()

    def validate_endpoint(self, value):
        if not value.startswith("https://"):
            raise serializers.ValidationError("Адреса підписки має починатися з https.")
        return value


class PushSubscriptionDeleteSerializer(serializers.Serializer):
    """Which browser subscription to forget."""

    endpoint = serializers.URLField(max_length=MAX_ENDPOINT_LENGTH)


class VapidPublicKeySerializer(serializers.Serializer):
    """The key a browser needs to subscribe to web push."""

    public_key = serializers.CharField()
