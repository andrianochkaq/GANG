import pytest

from apps.accounts.models import User
from apps.accounts.services.merge import merge_accounts
from apps.notifications.models import NotificationPreference, PushSubscription

pytestmark = pytest.mark.django_db


@pytest.fixture
def target():
    return User.objects.create_user("target", phone="+380501234567")


@pytest.fixture
def source():
    return User.objects.create_user("source", telegram_id=123456789)


def test_the_devices_of_the_source_go_to_the_target(target, source):
    PushSubscription.objects.create(
        user=source,
        endpoint="https://push.example/1",
        p256dh_key="key",
        auth_key="auth",
    )

    merge_accounts(target, source)

    subscription = PushSubscription.objects.get(user=target)
    assert subscription.endpoint == "https://push.example/1"


def test_the_channels_of_the_source_replace_untouched_ones(target, source):
    NotificationPreference.objects.create(user=target)
    NotificationPreference.objects.create(user=source, is_telegram_enabled=True)

    merge_accounts(target, source)

    assert NotificationPreference.objects.get(user=target).is_telegram_enabled is True


def test_the_channels_the_person_chose_are_kept(target, source):
    NotificationPreference.objects.create(user=target, is_web_push_enabled=True)
    NotificationPreference.objects.create(user=source, is_telegram_enabled=True)

    merge_accounts(target, source)

    preference = NotificationPreference.objects.get(user=target)
    assert preference.is_web_push_enabled is True
    assert preference.is_telegram_enabled is False
