import pytest
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.notifications.models import NotificationPreference, PushSubscription

pytestmark = pytest.mark.django_db

SETTINGS_URL = "/api/notifications/settings/"
SUBSCRIPTIONS_URL = "/api/notifications/push-subscriptions/"
VAPID_URL = "/api/notifications/vapid-public-key/"

SUBSCRIPTION = {
    "endpoint": "https://push.example/browser-one",
    "keys": {"p256dh": "p256dh-one", "auth": "auth-one"},
}


def client_for(user):
    api_client = APIClient()
    api_client.force_authenticate(user=user)
    return api_client


@pytest.fixture
def user():
    return User.objects.create_user("anna", email="anna@example.com")


@pytest.fixture
def telegram_user():
    return User.objects.create_user(
        "ivan", email="ivan@example.com", telegram_id=555000
    )


def test_first_read_makes_the_choice_with_both_channels_off(user):
    response = client_for(user).get(SETTINGS_URL)

    assert response.status_code == 200
    assert response.data["is_web_push_enabled"] is False
    assert response.data["is_telegram_enabled"] is False
    assert response.data["is_telegram_available"] is False
    assert response.data["has_push_subscription"] is False
    assert NotificationPreference.objects.filter(user=user).count() == 1


def test_each_channel_is_turned_on_by_itself(telegram_user):
    only_push = client_for(telegram_user).patch(
        SETTINGS_URL, {"is_web_push_enabled": True}, format="json"
    )
    both = client_for(telegram_user).patch(
        SETTINGS_URL, {"is_telegram_enabled": True}, format="json"
    )
    only_telegram = client_for(telegram_user).patch(
        SETTINGS_URL, {"is_web_push_enabled": False}, format="json"
    )

    assert only_push.status_code == 200
    assert only_push.data["is_web_push_enabled"] is True
    assert only_push.data["is_telegram_enabled"] is False
    assert both.data["is_web_push_enabled"] is True
    assert both.data["is_telegram_enabled"] is True
    assert only_telegram.data["is_web_push_enabled"] is False
    assert only_telegram.data["is_telegram_enabled"] is True


def test_both_channels_can_be_turned_off_again(telegram_user):
    client_for(telegram_user).patch(
        SETTINGS_URL,
        {"is_web_push_enabled": True, "is_telegram_enabled": True},
        format="json",
    )

    response = client_for(telegram_user).patch(
        SETTINGS_URL,
        {"is_web_push_enabled": False, "is_telegram_enabled": False},
        format="json",
    )

    assert response.data["is_web_push_enabled"] is False
    assert response.data["is_telegram_enabled"] is False


def test_telegram_is_available_for_a_linked_account(telegram_user):
    response = client_for(telegram_user).get(SETTINGS_URL)

    assert response.data["is_telegram_available"] is True


def test_turning_telegram_on_without_a_link_is_refused_with_a_message(user):
    response = client_for(user).patch(
        SETTINGS_URL, {"is_telegram_enabled": True}, format="json"
    )

    assert response.status_code == 400
    assert response.data["code"] == "validation_error"
    message = str(response.data["fields"]["is_telegram_enabled"])
    assert "Telegram" in message
    assert "прив’яжіть" in message
    assert NotificationPreference.objects.get(user=user).is_telegram_enabled is False


def test_a_refused_telegram_does_not_change_the_other_channel(user):
    response = client_for(user).patch(
        SETTINGS_URL,
        {"is_web_push_enabled": True, "is_telegram_enabled": True},
        format="json",
    )

    assert response.status_code == 400
    assert NotificationPreference.objects.get(user=user).is_web_push_enabled is False


def test_web_push_can_be_turned_on_without_a_telegram_link(user):
    response = client_for(user).patch(
        SETTINGS_URL, {"is_web_push_enabled": True}, format="json"
    )

    assert response.status_code == 200
    assert response.data["is_web_push_enabled"] is True


def test_turning_telegram_off_never_needs_a_link(user):
    response = client_for(user).patch(
        SETTINGS_URL, {"is_telegram_enabled": False}, format="json"
    )

    assert response.status_code == 200


def test_a_wrong_value_is_refused(user):
    response = client_for(user).patch(
        SETTINGS_URL, {"is_web_push_enabled": "maybe"}, format="json"
    )

    assert response.status_code == 400
    assert "is_web_push_enabled" in response.data["fields"]


def test_settings_say_whether_push_is_configured_and_subscribed(user, settings):
    settings.VAPID_PUBLIC_KEY = ""
    before = client_for(user).get(SETTINGS_URL)
    client_for(user).post(SUBSCRIPTIONS_URL, SUBSCRIPTION, format="json")
    settings.VAPID_PUBLIC_KEY = "public"
    settings.VAPID_PRIVATE_KEY = "private"
    settings.VAPID_SUBJECT = "mailto:owner@freecook.example"

    after = client_for(user).get(SETTINGS_URL)

    assert before.data["is_web_push_configured"] is False
    assert before.data["has_push_subscription"] is False
    assert after.data["is_web_push_configured"] is True
    assert after.data["has_push_subscription"] is True


def test_every_person_has_their_own_choice(user, telegram_user):
    client_for(telegram_user).patch(
        SETTINGS_URL, {"is_telegram_enabled": True}, format="json"
    )

    response = client_for(user).get(SETTINGS_URL)

    assert response.data["is_telegram_enabled"] is False


def test_settings_cannot_be_replaced_with_put(user):
    response = client_for(user).put(SETTINGS_URL, {}, format="json")

    assert response.status_code == 405


@pytest.mark.parametrize("url", [SETTINGS_URL, SUBSCRIPTIONS_URL, VAPID_URL])
def test_every_endpoint_needs_signing_in(url):
    response = APIClient().get(url)

    assert response.status_code in (401, 403)


def test_a_browser_subscribes(user):
    response = client_for(user).post(SUBSCRIPTIONS_URL, SUBSCRIPTION, format="json")

    assert response.status_code == 201
    subscription = PushSubscription.objects.get()
    assert subscription.user == user
    assert subscription.endpoint == SUBSCRIPTION["endpoint"]
    assert subscription.p256dh_key == "p256dh-one"
    assert subscription.auth_key == "auth-one"


def test_subscribing_again_updates_the_keys(user):
    client_for(user).post(SUBSCRIPTIONS_URL, SUBSCRIPTION, format="json")
    renewed = dict(SUBSCRIPTION, keys={"p256dh": "p256dh-new", "auth": "auth-new"})

    response = client_for(user).post(SUBSCRIPTIONS_URL, renewed, format="json")

    assert response.status_code == 200
    subscription = PushSubscription.objects.get()
    assert subscription.p256dh_key == "p256dh-new"
    assert subscription.auth_key == "auth-new"


def test_a_browser_goes_to_the_person_who_signed_in_last(user, telegram_user):
    client_for(user).post(SUBSCRIPTIONS_URL, SUBSCRIPTION, format="json")

    client_for(telegram_user).post(SUBSCRIPTIONS_URL, SUBSCRIPTION, format="json")

    assert PushSubscription.objects.get().user == telegram_user


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"endpoint": "https://push.example/x"},
        {"keys": {"p256dh": "a", "auth": "b"}},
        {"endpoint": "https://push.example/x", "keys": {"p256dh": "a"}},
        {"endpoint": "http://push.example/x", "keys": {"p256dh": "a", "auth": "b"}},
        {"endpoint": "not a url", "keys": {"p256dh": "a", "auth": "b"}},
    ],
)
def test_a_wrong_subscription_is_refused(user, body):
    response = client_for(user).post(SUBSCRIPTIONS_URL, body, format="json")

    assert response.status_code == 400
    assert response.data["code"] == "validation_error"
    assert PushSubscription.objects.count() == 0


def test_a_browser_unsubscribes(user):
    client_for(user).post(SUBSCRIPTIONS_URL, SUBSCRIPTION, format="json")

    response = client_for(user).delete(
        SUBSCRIPTIONS_URL, {"endpoint": SUBSCRIPTION["endpoint"]}, format="json"
    )

    assert response.status_code == 204
    assert PushSubscription.objects.count() == 0


def test_nobody_can_remove_the_subscription_of_someone_else(user, telegram_user):
    client_for(user).post(SUBSCRIPTIONS_URL, SUBSCRIPTION, format="json")

    response = client_for(telegram_user).delete(
        SUBSCRIPTIONS_URL, {"endpoint": SUBSCRIPTION["endpoint"]}, format="json"
    )

    assert response.status_code == 204
    assert PushSubscription.objects.count() == 1


def test_unsubscribing_needs_an_endpoint(user):
    response = client_for(user).delete(SUBSCRIPTIONS_URL, {}, format="json")

    assert response.status_code == 400


def test_the_public_key_is_given_to_the_browser(user, settings):
    settings.VAPID_PUBLIC_KEY = "public-key"

    response = client_for(user).get(VAPID_URL)

    assert response.status_code == 200
    assert response.data == {"public_key": "public-key"}


def test_the_public_key_is_not_there_until_push_is_configured(user, settings):
    settings.VAPID_PUBLIC_KEY = ""

    response = client_for(user).get(VAPID_URL)

    assert response.status_code == 404
    assert response.data["code"] == "push_not_configured"
