import re
from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch

import pytest
from django.core import mail
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from apps.accounts.models import (
    CodePurpose,
    OneTimeCode,
    TelegramLoginRequest,
    User,
    UserProfile,
)
from apps.accounts.services import account_deletion
from apps.accounts.services.account_deletion import (
    DeletionForbiddenError,
    DeletionMethodUnavailableError,
    erase_account,
    read_deletion_target,
)
from apps.accounts.services.codes import issue_code
from apps.accounts.tasks import send_account_deletion_code
from apps.accounts.telegram_bot import TelegramError
from apps.chef.models import ChefConversation
from apps.fridges.models import (
    Fridge,
    FridgeMembership,
    FridgeRole,
    MembershipStatus,
)
from apps.fridges.services import create_fridge
from apps.nutrition.models import FoodLog, FoodMeal, WaterLog
from apps.products.models import FridgeItem
from apps.products.tests.factories import make_category
from apps.recipes.models import Recipe
from core.sms import LocMemSmsBackend

pytestmark = pytest.mark.django_db

CODE_URL = "/api/me/deletion/code/"
DELETION_URL = "/api/me/deletion/"
EMAIL = "anna@example.com"
PHONE_NUMBER = "+380501234567"
TELEGRAM_ID = 123456789
WRONG_CODE = "000000"


@pytest.fixture(autouse=True)
def isolated_environment(settings, monkeypatch):
    # Throttle counters must not leak between tests or into a real Redis.
    settings.CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "LOCATION": "account-deletion-tests",
        },
    }
    settings.SMS_BACKEND = "core.sms.LocMemSmsBackend"
    cache.clear()
    LocMemSmsBackend.outbox.clear()
    # Run the task at once instead of sending it to a broker.
    monkeypatch.setattr(
        "apps.accounts.views.deletion.send_account_deletion_code.delay",
        send_account_deletion_code,
    )


@pytest.fixture(autouse=True)
def silent_notifications():
    # The new owner of a fridge is told through the queue; tests have none.
    with patch("apps.fridges.ownership.send_notification"):
        yield


@pytest.fixture
def telegram_messages(monkeypatch):
    """Collect what the bot would send as ``(chat_id, text)``."""
    messages = []
    monkeypatch.setattr(
        "apps.accounts.views.deletion.send_telegram_message",
        lambda chat_id, text: messages.append((chat_id, text)),
    )
    return messages


@pytest.fixture
def user():
    return User.objects.create_user(
        "anna",
        email=EMAIL,
        is_email_verified=True,
        phone=PHONE_NUMBER,
        telegram_id=TELEGRAM_ID,
        password="correct-horse-battery",
    )


def build_client(user):
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(user)}")
    return client


def request_code(user, method):
    return build_client(user).post(CODE_URL, {"method": method}, format="json")


def delete_account(user, method, code):
    body = {"method": method, "code": code}
    return build_client(user).post(DELETION_URL, body, format="json")


def read_emailed_code():
    return re.search(r"[0-9]{6}", mail.outbox[-1].body).group()


def read_texted_code():
    return re.search(r"[0-9]{6}", LocMemSmsBackend.outbox[-1].text).group()


# --- everything needs a signed-in user ---


@pytest.mark.parametrize("url", [CODE_URL, DELETION_URL])
def test_every_endpoint_needs_a_signed_in_user(url):
    assert APIClient().post(url).status_code == 401


# --- asking for the code ---


def test_the_code_can_be_sent_by_email(user):
    response = request_code(user, "email")

    assert response.status_code == 200
    assert response.json() == {"resend_after_seconds": 60}
    assert mail.outbox[0].to == [EMAIL]
    assert "видалення" in mail.outbox[0].subject.lower()


def test_the_code_can_be_sent_by_sms(user):
    response = request_code(user, "phone")

    assert response.status_code == 200
    assert LocMemSmsBackend.outbox[0].phone_number == PHONE_NUMBER
    assert "видалення облікового запису" in LocMemSmsBackend.outbox[0].text


def test_the_code_can_be_sent_through_telegram(user, telegram_messages):
    response = request_code(user, "telegram")

    assert response.status_code == 200
    chat_id, text = telegram_messages[0]
    assert chat_id == TELEGRAM_ID
    assert re.search(r"[0-9]{6}", text)


def test_a_code_is_stored_for_the_deletion_purpose_only(user):
    request_code(user, "email")

    code = OneTimeCode.objects.get()
    assert code.purpose == CodePurpose.ACCOUNT_DELETION
    assert code.target == EMAIL


def test_an_unconfirmed_email_gets_no_code():
    user = User.objects.create_user("olga", email=EMAIL, phone=PHONE_NUMBER)

    response = request_code(user, "email")

    assert response.status_code == 409
    assert response.json()["code"] == "method_not_linked"
    assert mail.outbox == []


def test_a_method_the_account_does_not_have_gets_no_code():
    user = User.objects.create_user("olga", phone=PHONE_NUMBER)

    response = request_code(user, "telegram")

    assert response.status_code == 409
    assert response.json()["code"] == "method_not_linked"
    assert OneTimeCode.objects.count() == 0


def test_an_unknown_method_is_refused(user):
    response = request_code(user, "pigeon")

    assert response.status_code == 400
    assert "method" in response.json()["fields"]


def test_a_second_code_too_soon_is_refused(user):
    request_code(user, "email")

    response = request_code(user, "email")

    assert response.status_code == 429
    assert response.json()["code"] == "code_resend_too_soon"
    assert len(mail.outbox) == 1


def test_a_failing_bot_gives_a_service_error(user, monkeypatch):
    def fail(chat_id, text):
        raise TelegramError("down")

    monkeypatch.setattr("apps.accounts.views.deletion.send_telegram_message", fail)

    response = request_code(user, "telegram")

    assert response.status_code == 503
    assert response.json()["code"] == "telegram_unavailable"


def test_a_staff_account_gets_no_code():
    staff = User.objects.create_user(
        "admin", email=EMAIL, is_email_verified=True, is_staff=True
    )

    response = request_code(staff, "email")

    assert response.status_code == 403
    assert response.json()["code"] == "account_deletion_forbidden"
    assert mail.outbox == []


# --- deleting with the code ---


def test_the_right_code_deletes_the_account(user):
    request_code(user, "email")

    response = delete_account(user, "email", read_emailed_code())

    assert response.status_code == 204
    assert not User.objects.filter(nickname="anna").exists()


def test_the_code_from_sms_deletes_the_account(user):
    request_code(user, "phone")

    response = delete_account(user, "phone", read_texted_code())

    assert response.status_code == 204
    assert User.objects.count() == 0


def test_the_code_from_telegram_deletes_the_account(user, telegram_messages):
    request_code(user, "telegram")
    code = re.search(r"[0-9]{6}", telegram_messages[0][1]).group()

    response = delete_account(user, "telegram", code)

    assert response.status_code == 204
    assert User.objects.count() == 0


def test_a_wrong_code_keeps_the_account(user):
    request_code(user, "email")

    response = delete_account(user, "email", WRONG_CODE)

    assert response.status_code == 400
    assert response.json()["code"] == "code_invalid"
    assert User.objects.filter(pk=user.pk).exists()


def test_deleting_without_asking_for_a_code_is_refused(user):
    response = delete_account(user, "email", WRONG_CODE)

    assert response.status_code == 400
    assert User.objects.filter(pk=user.pk).exists()


def test_a_code_made_for_another_purpose_does_not_delete(user):
    code = issue_code(CodePurpose.EMAIL_LINK, EMAIL)

    response = delete_account(user, "email", code)

    assert response.status_code == 400
    assert User.objects.filter(pk=user.pk).exists()


def test_a_code_sent_to_the_phone_does_not_work_for_the_email(user):
    request_code(user, "phone")

    response = delete_account(user, "email", read_texted_code())

    assert response.status_code == 400
    assert User.objects.filter(pk=user.pk).exists()


def test_an_expired_code_does_not_delete(user):
    request_code(user, "email")
    code = read_emailed_code()
    OneTimeCode.objects.update(expires_at=timezone.now() - timedelta(minutes=1))

    response = delete_account(user, "email", code)

    assert response.status_code == 400
    assert response.json()["code"] == "code_expired"
    assert User.objects.filter(pk=user.pk).exists()


def test_a_malformed_code_is_a_validation_error(user):
    response = delete_account(user, "email", "12ab")

    assert response.status_code == 400
    assert "code" in response.json()["fields"]


def test_a_staff_account_cannot_be_deleted():
    staff = User.objects.create_user(
        "admin", email=EMAIL, is_email_verified=True, is_staff=True
    )
    code = issue_code(CodePurpose.ACCOUNT_DELETION, EMAIL)

    response = delete_account(staff, "email", code)

    assert response.status_code == 403
    assert User.objects.filter(pk=staff.pk).exists()


def test_a_deleted_account_can_no_longer_use_its_tokens(user):
    client = build_client(user)
    refresh = str(RefreshToken.for_user(user))
    request_code(user, "email")
    delete_account(user, "email", read_emailed_code())

    me_response = client.get("/api/me/")
    refresh_response = APIClient().post(
        "/api/auth/refresh/", {"refresh": refresh}, format="json"
    )

    assert me_response.status_code == 401
    assert refresh_response.status_code == 401


# --- what the deletion removes ---


def test_the_codes_and_requests_and_tokens_of_the_person_are_removed(user):
    request_code(user, "email")
    code = read_emailed_code()
    OneTimeCode.objects.create(
        purpose=CodePurpose.PHONE_LOGIN,
        target=PHONE_NUMBER,
        code_hash="x",
        expires_at=timezone.now(),
    )
    TelegramLoginRequest.objects.create(
        token="confirmed-by-anna",
        telegram_id=TELEGRAM_ID,
        expires_at=timezone.now(),
    )
    TelegramLoginRequest.objects.create(
        token="somebody-else", expires_at=timezone.now()
    )
    RefreshToken.for_user(user)

    response = delete_account(user, "email", code)

    assert response.status_code == 204
    assert OneTimeCode.objects.count() == 0
    assert list(TelegramLoginRequest.objects.values_list("token", flat=True)) == [
        "somebody-else"
    ]
    assert OutstandingToken.objects.count() == 0


def test_the_codes_of_other_people_stay(user):
    OneTimeCode.objects.create(
        purpose=CodePurpose.PHONE_LOGIN,
        target="+380671234567",
        code_hash="x",
        expires_at=timezone.now(),
    )

    erase_account(user)

    assert OneTimeCode.objects.count() == 1


def test_the_personal_data_is_removed(user):
    other = User.objects.create_user("olga", email="olga@example.com")
    UserProfile.objects.create(user=user)
    recipe = Recipe.objects.create(user=user, title="Борщ")
    FoodLog.objects.create(
        user=user,
        day=timezone.localdate(),
        meal=FoodMeal.LUNCH,
        name="Борщ",
        recipe=recipe,
        amount_g=Decimal("300"),
        kcal_per_100g=Decimal("50"),
        protein_per_100g=Decimal("2"),
        fat_per_100g=Decimal("2"),
        carbs_per_100g=Decimal("6"),
        kcal=Decimal("150"),
        protein_g=Decimal("6"),
        fat_g=Decimal("6"),
        carbs_g=Decimal("18"),
    )
    WaterLog.objects.create(user=user, amount_ml=250)
    fridge = create_fridge(user, "Дача")
    ChefConversation.objects.create(user=user, fridge=fridge)
    Recipe.objects.create(user=other, title="Чужий борщ")

    erase_account(user)

    assert not UserProfile.objects.exists()
    assert list(Recipe.objects.values_list("title", flat=True)) == ["Чужий борщ"]
    assert not FoodLog.objects.exists()
    assert not WaterLog.objects.exists()
    assert not ChefConversation.objects.exists()
    assert not FridgeMembership.objects.filter(user_id=user.pk).exists()


def test_a_shared_fridge_gets_a_new_owner(user):
    member = User.objects.create_user("olga", email="olga@example.com")
    fridge = create_fridge(user, "Дача")
    FridgeMembership.objects.create(
        fridge=fridge, user=member, status=MembershipStatus.ACTIVE
    )

    erase_account(user)

    fridge.refresh_from_db()
    assert fridge.owner == member
    assert FridgeMembership.objects.get(fridge=fridge).role == FridgeRole.OWNER


def test_the_products_of_a_shared_fridge_stay_without_the_name(user):
    member = User.objects.create_user("olga", email="olga@example.com")
    fridge = create_fridge(user, "Дача")
    FridgeMembership.objects.create(
        fridge=fridge, user=member, status=MembershipStatus.ACTIVE
    )
    item = FridgeItem.objects.create(
        fridge=fridge,
        category=make_category(),
        name="Молоко",
        quantity=Decimal("1"),
        unit="l",
        added_by=user,
    )

    erase_account(user)

    item.refresh_from_db()
    assert item.added_by is None


def test_a_fridge_with_nobody_else_is_deleted(user):
    create_fridge(user, "Дача")

    erase_account(user)

    assert Fridge.objects.count() == 0


def test_a_failed_deletion_changes_nothing(user, monkeypatch):
    create_fridge(user, "Дача")
    RefreshToken.for_user(user)
    OneTimeCode.objects.create(
        purpose=CodePurpose.EMAIL_VERIFICATION,
        target=EMAIL,
        code_hash="x",
        expires_at=timezone.now(),
    )

    def fail(person):
        raise RuntimeError("the database went away")

    monkeypatch.setattr(account_deletion, "delete_account", fail)

    with pytest.raises(RuntimeError):
        erase_account(user)

    assert OutstandingToken.objects.count() == 1
    assert OneTimeCode.objects.count() == 1


def test_erase_account_refuses_an_administrator():
    staff = User.objects.create_user("admin", email=EMAIL, is_superuser=True)

    with pytest.raises(DeletionForbiddenError):
        erase_account(staff)

    assert User.objects.filter(pk=staff.pk).exists()


# --- the contact a code goes to ---


def test_the_target_is_the_normalized_contact(user):
    assert read_deletion_target(user, "email") == EMAIL
    assert read_deletion_target(user, "phone") == PHONE_NUMBER
    assert read_deletion_target(user, "telegram") == str(TELEGRAM_ID)


def test_a_missing_contact_has_no_target():
    user = User.objects.create_user("olga", phone=PHONE_NUMBER)

    with pytest.raises(DeletionMethodUnavailableError):
        read_deletion_target(user, "email")
