import json
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from pywebpush import WebPushException

from apps.accounts.models import User
from apps.accounts.telegram_bot import TelegramError, send_telegram_message
from apps.notifications.models import NotificationPreference, PushSubscription
from apps.notifications.services import (
    CHANNEL_TELEGRAM,
    CHANNEL_WEB_PUSH,
    notify_user,
)
from apps.notifications.tasks import send_notification

pytestmark = pytest.mark.django_db

TITLE = "Вода"
BODY = "Час випити склянку води."
URL = "https://freecook.example/water"


@pytest.fixture(autouse=True)
def vapid_settings(settings):
    settings.VAPID_PUBLIC_KEY = "public-key"
    settings.VAPID_PRIVATE_KEY = "private-key"
    settings.VAPID_SUBJECT = "mailto:owner@freecook.example"


@pytest.fixture
def push():
    with patch("apps.notifications.services.webpush") as mocked:
        yield mocked


@pytest.fixture
def telegram():
    with patch("apps.notifications.services.send_telegram_message") as mocked:
        yield mocked


@pytest.fixture
def user():
    return User.objects.create_user(
        "anna", email="anna@example.com", telegram_id=555000
    )


def turn_on(user, is_web_push_enabled=False, is_telegram_enabled=False):
    return NotificationPreference.objects.create(
        user=user,
        is_web_push_enabled=is_web_push_enabled,
        is_telegram_enabled=is_telegram_enabled,
    )


def subscribe(user, name="one"):
    return PushSubscription.objects.create(
        user=user,
        endpoint=f"https://push.example/{name}",
        p256dh_key=f"p256dh-{name}",
        auth_key=f"auth-{name}",
    )


def refused(status_code):
    response = SimpleNamespace(status_code=status_code)
    return WebPushException("refused", response=response)


def fail_endpoint(name, error):
    """A push mock that fails for one browser and accepts the others."""

    def push_to(**kwargs):
        if kwargs["subscription_info"]["endpoint"].endswith(f"/{name}"):
            raise error

    return push_to


def test_both_channels_on_send_a_push_and_a_telegram_message(user, push, telegram):
    turn_on(user, is_web_push_enabled=True, is_telegram_enabled=True)
    subscribe(user)

    result = notify_user(user, TITLE, BODY, URL)

    assert result.sent == (CHANNEL_WEB_PUSH, CHANNEL_TELEGRAM)
    assert result.failed == ()
    assert push.call_count == 1
    pushed = push.call_args.kwargs
    assert pushed["subscription_info"] == {
        "endpoint": "https://push.example/one",
        "keys": {"p256dh": "p256dh-one", "auth": "auth-one"},
    }
    assert json.loads(pushed["data"]) == {"title": TITLE, "body": BODY, "url": URL}
    assert pushed["vapid_private_key"] == "private-key"
    assert pushed["vapid_claims"] == {"sub": "mailto:owner@freecook.example"}
    telegram.assert_called_once_with(555000, f"{TITLE}\n{BODY}\n{URL}")


def test_both_channels_off_send_nothing(user, push, telegram):
    turn_on(user)
    subscribe(user)

    result = notify_user(user, TITLE, BODY)

    assert result.sent == ()
    assert result.failed == ()
    push.assert_not_called()
    telegram.assert_not_called()


def test_a_user_without_a_saved_choice_gets_nothing(user, push, telegram):
    subscribe(user)

    result = notify_user(user, TITLE, BODY)

    assert result.sent == ()
    push.assert_not_called()
    telegram.assert_not_called()


def test_only_web_push_on_sends_no_telegram_message(user, push, telegram):
    turn_on(user, is_web_push_enabled=True)
    subscribe(user)

    result = notify_user(user, TITLE, BODY)

    assert result.sent == (CHANNEL_WEB_PUSH,)
    assert push.call_count == 1
    telegram.assert_not_called()


def test_only_telegram_on_sends_no_push(user, push, telegram):
    turn_on(user, is_telegram_enabled=True)
    subscribe(user)

    result = notify_user(user, TITLE, BODY)

    assert result.sent == (CHANNEL_TELEGRAM,)
    push.assert_not_called()
    telegram.assert_called_once_with(555000, f"{TITLE}\n{BODY}")


def test_every_subscribed_browser_gets_the_push(user, push, telegram):
    turn_on(user, is_web_push_enabled=True)
    subscribe(user, "phone")
    subscribe(user, "laptop")

    notify_user(user, TITLE, BODY)

    infos = [call.kwargs["subscription_info"] for call in push.mock_calls]
    assert {info["endpoint"] for info in infos} == {
        "https://push.example/phone",
        "https://push.example/laptop",
    }
    claims = [call.kwargs["vapid_claims"] for call in push.mock_calls]
    assert claims[0] is not claims[1]


def test_a_failing_telegram_does_not_stop_the_push(user, push, telegram):
    turn_on(user, is_web_push_enabled=True, is_telegram_enabled=True)
    subscribe(user)
    telegram.side_effect = TelegramError("sendMessage failed: HTTPError.")

    result = notify_user(user, TITLE, BODY)

    assert result.sent == (CHANNEL_WEB_PUSH,)
    assert result.failed == (CHANNEL_TELEGRAM,)
    assert push.call_count == 1


def test_a_failing_push_does_not_stop_telegram(user, push, telegram):
    turn_on(user, is_web_push_enabled=True, is_telegram_enabled=True)
    subscribe(user)
    push.side_effect = refused(500)

    result = notify_user(user, TITLE, BODY)

    assert result.sent == (CHANNEL_TELEGRAM,)
    assert result.failed == (CHANNEL_WEB_PUSH,)
    telegram.assert_called_once()
    assert PushSubscription.objects.count() == 1


def test_an_unexpected_error_in_a_channel_does_not_stop_the_other(user, push, telegram):
    turn_on(user, is_web_push_enabled=True, is_telegram_enabled=True)
    subscribe(user)
    telegram.side_effect = RuntimeError("boom")

    result = notify_user(user, TITLE, BODY)

    assert result.sent == (CHANNEL_WEB_PUSH,)
    assert result.failed == (CHANNEL_TELEGRAM,)


@pytest.mark.parametrize("status_code", [404, 410])
def test_an_expired_subscription_is_removed(user, push, telegram, status_code):
    turn_on(user, is_web_push_enabled=True)
    subscribe(user, "gone")
    subscribe(user, "alive")
    push.side_effect = fail_endpoint("gone", refused(status_code))

    result = notify_user(user, TITLE, BODY)

    assert result.sent == (CHANNEL_WEB_PUSH,)
    assert list(PushSubscription.objects.values_list("endpoint", flat=True)) == [
        "https://push.example/alive"
    ]


def test_when_every_subscription_expired_the_channel_has_nothing_to_send(user, push):
    turn_on(user, is_web_push_enabled=True)
    subscribe(user, "one")
    subscribe(user, "two")
    push.side_effect = refused(410)

    result = notify_user(user, TITLE, BODY)

    assert result.sent == ()
    assert result.failed == ()
    assert PushSubscription.objects.count() == 0


def test_a_failing_browser_does_not_stop_the_other_browsers(user, push):
    turn_on(user, is_web_push_enabled=True)
    subscribe(user, "broken")
    subscribe(user, "fine")
    push.side_effect = fail_endpoint("broken", OSError("network down"))

    result = notify_user(user, TITLE, BODY)

    assert result.sent == (CHANNEL_WEB_PUSH,)
    assert PushSubscription.objects.count() == 2


def test_push_on_with_no_browser_subscribed_sends_nothing(user, push):
    turn_on(user, is_web_push_enabled=True)

    result = notify_user(user, TITLE, BODY)

    assert result.sent == ()
    assert result.failed == ()
    push.assert_not_called()


def test_telegram_on_without_a_telegram_link_sends_nothing(push, telegram):
    plain_user = User.objects.create_user("olga", email="olga@example.com")
    turn_on(plain_user, is_telegram_enabled=True)

    result = notify_user(plain_user, TITLE, BODY)

    assert result.sent == ()
    assert result.failed == ()
    telegram.assert_not_called()


def test_push_without_the_vapid_setup_is_a_failed_channel(
    user, push, telegram, settings
):
    settings.VAPID_PRIVATE_KEY = ""
    turn_on(user, is_web_push_enabled=True, is_telegram_enabled=True)
    subscribe(user)

    result = notify_user(user, TITLE, BODY)

    assert result.failed == (CHANNEL_WEB_PUSH,)
    assert result.sent == (CHANNEL_TELEGRAM,)
    push.assert_not_called()


def test_failures_are_logged_without_addresses_or_keys(user, push, caplog):
    turn_on(user, is_web_push_enabled=True)
    subscribe(user, "secret-endpoint")
    push.side_effect = refused(500)

    notify_user(user, TITLE, BODY)

    assert caplog.records
    assert "secret-endpoint" not in caplog.text
    assert "auth-secret-endpoint" not in caplog.text
    assert "private-key" not in caplog.text


def test_send_telegram_message_calls_the_bot_api():
    with patch("apps.accounts.telegram_bot.call_telegram_api") as call_api:
        send_telegram_message(555000, "Привіт")

    call_api.assert_called_once_with(
        "sendMessage", {"chat_id": 555000, "text": "Привіт"}
    )


def test_send_telegram_message_reports_a_failure():
    with patch(
        "apps.accounts.telegram_bot.call_telegram_api",
        side_effect=TelegramError("sendMessage failed: OSError."),
    ):
        with pytest.raises(TelegramError):
            send_telegram_message(555000, "Привіт")


def test_the_task_sends_and_reports_the_channels(user, push, telegram):
    turn_on(user, is_web_push_enabled=True, is_telegram_enabled=True)
    subscribe(user)

    outcome = send_notification(user.pk, TITLE, BODY)

    assert outcome == {"sent": ["web_push", "telegram"], "failed": []}


def test_the_task_ignores_a_user_that_is_gone(push, telegram):
    outcome = send_notification("5f0c6e3c-6f0f-4f43-9d3a-0d1b7a1a1a1a", TITLE, BODY)

    assert outcome == {"sent": [], "failed": []}
    push.assert_not_called()
    telegram.assert_not_called()


def test_a_browser_refusing_with_an_error_status_keeps_its_subscription(user, push):
    turn_on(user, is_web_push_enabled=True)
    subscribe(user, "moody")
    subscribe(user, "fine")
    push.side_effect = fail_endpoint("moody", refused(503))

    result = notify_user(user, TITLE, BODY)

    assert result.sent == (CHANNEL_WEB_PUSH,)
    assert PushSubscription.objects.count() == 2
