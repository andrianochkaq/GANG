import re

import pytest
from django.core import mail
from django.core.cache import cache
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from apps.accounts.models import CodePurpose, TelegramLoginRequest, User
from apps.accounts.services import linking
from apps.accounts.services.codes import issue_code
from apps.accounts.services.email_accounts import register_email_user
from apps.accounts.services.password_reset import find_user_for_password_reset
from apps.accounts.services.telegram_login import (
    TelegramLoginNotFoundError,
    confirm_login_request,
    read_login_result,
    start_login_request,
)
from apps.accounts.tasks import send_email_code
from apps.fridges.models import Fridge
from core.sms import LocMemSmsBackend

pytestmark = pytest.mark.django_db

EMAIL_CODE_URL = "/api/me/login-methods/email/code/"
EMAIL_URL = "/api/me/login-methods/email/"
PHONE_CODE_URL = "/api/me/login-methods/phone/code/"
PHONE_URL = "/api/me/login-methods/phone/"
TELEGRAM_START_URL = "/api/me/login-methods/telegram/start/"
TELEGRAM_URL = "/api/me/login-methods/telegram/"
MERGE_URL = "/api/me/merge/"
EMAIL_LOGIN_URL = "/api/auth/email-login/"
EMAIL = "anna@example.com"
PASSWORD = "correct-horse-battery"
OTHER_PASSWORD = "another-long-password"
PHONE_NUMBER = "+380501234567"
OTHER_PHONE_NUMBER = "+380671234567"
TELEGRAM_ID = 123456789
BOT_USERNAME = "FreeCookTestBot"


@pytest.fixture(autouse=True)
def isolated_environment(settings, monkeypatch):
    # Throttle counters must not leak between tests or into a real Redis.
    settings.CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "LOCATION": "linking-tests",
        },
    }
    settings.SMS_BACKEND = "core.sms.LocMemSmsBackend"
    settings.TELEGRAM_BOT_USERNAME = BOT_USERNAME
    cache.clear()
    LocMemSmsBackend.outbox.clear()
    # Run the task at once instead of sending it to a broker.
    monkeypatch.setattr(
        "apps.accounts.views.linking.send_email_code.delay",
        send_email_code,
    )


@pytest.fixture
def phone_user():
    return User.objects.create_user("phone_user", phone=PHONE_NUMBER)


@pytest.fixture
def api_client(phone_user):
    return build_client(phone_user)


def build_client(user):
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(user)}")
    return client


def request_email_code(api_client, email=EMAIL, password=PASSWORD):
    body = {"email": email, "password": password}
    return api_client.post(EMAIL_CODE_URL, body, format="json")


def read_emailed_code():
    return re.search(r"[0-9]{6}", mail.outbox[-1].body).group()


def link_email(api_client, code, email=EMAIL, password=PASSWORD):
    body = {"email": email, "password": password, "code": code}
    return api_client.post(EMAIL_URL, body, format="json")


def add_email(api_client, email=EMAIL, password=PASSWORD):
    """Run the whole email flow and return the answer to the last step."""
    request_email_code(api_client, email, password)
    return link_email(api_client, read_emailed_code(), email, password)


def request_phone_code(api_client, phone=OTHER_PHONE_NUMBER):
    return api_client.post(PHONE_CODE_URL, {"phone": phone}, format="json")


def read_texted_code():
    return re.search(r"[0-9]{6}", LocMemSmsBackend.outbox[-1].text).group()


def add_phone(api_client, phone=OTHER_PHONE_NUMBER):
    """Run the whole phone flow and return the answer to the last step."""
    request_phone_code(api_client, phone)
    body = {"phone": phone, "code": read_texted_code()}
    return api_client.post(PHONE_URL, body, format="json")


def start_telegram(api_client):
    return api_client.post(TELEGRAM_START_URL).json()["token"]


def build_status_url(token):
    return f"/api/me/login-methods/telegram/status/{token}/"


def create_email_user(nickname="other", **fields):
    fields.setdefault("is_email_verified", True)
    fields.setdefault("password", OTHER_PASSWORD)
    return User.objects.create_user(nickname, email=EMAIL, **fields)


# --- everything needs a signed-in user ---


@pytest.mark.parametrize(
    ("method", "url"),
    [
        ("post", EMAIL_CODE_URL),
        ("post", EMAIL_URL),
        ("delete", EMAIL_URL),
        ("post", PHONE_CODE_URL),
        ("post", PHONE_URL),
        ("delete", PHONE_URL),
        ("post", TELEGRAM_START_URL),
        ("get", "/api/me/login-methods/telegram/status/some-token/"),
        ("delete", TELEGRAM_URL),
        ("post", MERGE_URL),
    ],
)
def test_every_endpoint_needs_a_signed_in_user(method, url):
    response = getattr(APIClient(), method)(url)

    assert response.status_code == 401


# --- adding an email ---


def test_a_phone_account_can_add_an_email(api_client, phone_user):
    response = add_email(api_client)

    assert response.status_code == 200
    assert response.json()["email"] == EMAIL
    assert response.json()["is_email_verified"] is True
    phone_user.refresh_from_db()
    assert phone_user.email == EMAIL
    assert phone_user.check_password(PASSWORD)
    assert phone_user.phone == PHONE_NUMBER


def test_a_phone_account_that_adds_an_email_can_reset_its_password(
    api_client, phone_user
):
    add_email(api_client)

    assert find_user_for_password_reset(EMAIL) == phone_user


def test_the_new_email_and_password_log_in(api_client, phone_user):
    add_email(api_client)

    response = APIClient().post(
        EMAIL_LOGIN_URL,
        {"email": EMAIL, "password": PASSWORD},
        format="json",
    )

    assert response.status_code == 200
    assert response.json()["is_new_user"] is False


def test_the_email_code_goes_to_the_email(api_client):
    response = request_email_code(api_client)

    assert response.status_code == 200
    assert response.json() == {"resend_after_seconds": 60}
    assert mail.outbox[0].to == [EMAIL]


def test_a_weak_password_is_refused_before_a_letter_is_sent(api_client):
    response = request_email_code(api_client, password="123")

    assert response.status_code == 400
    assert response.json()["code"] == "validation_error"
    assert "password" in response.json()["fields"]
    assert mail.outbox == []


def test_a_wrong_email_code_adds_nothing(api_client, phone_user):
    request_email_code(api_client)
    code = read_emailed_code()
    wrong_code = "000000" if code != "000000" else "111111"

    response = link_email(api_client, wrong_code)

    assert response.status_code == 400
    assert response.json()["code"] == "code_invalid"
    phone_user.refresh_from_db()
    assert phone_user.email is None


def test_a_login_code_does_not_add_an_email(api_client, phone_user):
    # A code asked for another purpose must not work here.
    code = issue_code(CodePurpose.EMAIL_VERIFICATION, EMAIL)

    response = link_email(api_client, code)

    assert response.status_code == 400
    phone_user.refresh_from_db()
    assert phone_user.email is None


def test_an_account_with_an_email_cannot_add_another(api_client, phone_user):
    add_email(api_client)
    mail.outbox.clear()

    response = request_email_code(api_client, "second@example.com")

    assert response.status_code == 409
    assert response.json()["code"] == "method_already_linked"
    assert mail.outbox == []


def test_a_code_goes_to_an_email_of_another_account_too(api_client):
    create_email_user()

    response = request_email_code(api_client)

    assert response.status_code == 200
    assert mail.outbox[0].to == [EMAIL]


def test_an_email_of_another_account_asks_for_a_merge(api_client, phone_user):
    create_email_user()

    response = add_email(api_client)

    assert response.status_code == 409
    assert response.json()["code"] == "merge_required"
    assert response.json()["merge_token"]
    assert response.json()["expires_in_seconds"] == 600
    phone_user.refresh_from_db()
    assert phone_user.email is None


def test_an_email_that_was_never_confirmed_is_not_a_claim(api_client, phone_user):
    stale_user = register_email_user(EMAIL, OTHER_PASSWORD)

    response = add_email(api_client)

    assert response.status_code == 200
    assert not User.objects.filter(pk=stale_user.pk).exists()
    phone_user.refresh_from_db()
    assert phone_user.email == EMAIL


# --- adding a phone ---


def test_an_email_account_can_add_a_phone():
    email_user = create_email_user()
    client = build_client(email_user)

    response = add_phone(client)

    assert response.status_code == 200
    assert response.json()["phone"] == OTHER_PHONE_NUMBER
    email_user.refresh_from_db()
    assert email_user.phone == OTHER_PHONE_NUMBER


def test_the_phone_code_goes_by_sms_to_the_normalized_number():
    client = build_client(create_email_user())

    response = request_phone_code(client, "067 123 45 67")

    assert response.status_code == 200
    assert LocMemSmsBackend.outbox[0].phone_number == OTHER_PHONE_NUMBER


def test_an_account_with_a_phone_cannot_add_another(api_client):
    response = request_phone_code(api_client)

    assert response.status_code == 409
    assert response.json()["code"] == "method_already_linked"
    assert LocMemSmsBackend.outbox == []


def test_a_wrong_sms_code_adds_nothing():
    email_user = create_email_user()
    client = build_client(email_user)
    request_phone_code(client)
    code = read_texted_code()
    wrong_code = "000000" if code != "000000" else "111111"

    response = client.post(
        PHONE_URL,
        {"phone": OTHER_PHONE_NUMBER, "code": wrong_code},
        format="json",
    )

    assert response.status_code == 400
    email_user.refresh_from_db()
    assert email_user.phone is None


def test_a_phone_of_another_account_asks_for_a_merge():
    client = build_client(create_email_user())
    User.objects.create_user("holder", phone=OTHER_PHONE_NUMBER)

    response = add_phone(client)

    assert response.status_code == 409
    assert response.json()["code"] == "merge_required"


# --- adding Telegram ---


def test_starting_gives_a_deep_link_for_this_user(api_client, phone_user):
    response = api_client.post(TELEGRAM_START_URL)

    assert response.status_code == 200
    body = response.json()
    assert body["deep_link"] == f"https://t.me/{BOT_USERNAME}?start={body['token']}"
    link_request = TelegramLoginRequest.objects.get(token=body["token"])
    assert link_request.linking_user == phone_user


def test_starting_fails_when_the_bot_is_not_set_up(api_client, settings):
    settings.TELEGRAM_BOT_USERNAME = ""

    response = api_client.post(TELEGRAM_START_URL)

    assert response.status_code == 503
    assert response.json()["code"] == "telegram_unavailable"


def test_an_account_with_telegram_cannot_add_it_again():
    user = User.objects.create_user("telegram_user", telegram_id=TELEGRAM_ID)

    response = build_client(user).post(TELEGRAM_START_URL)

    assert response.status_code == 409
    assert response.json()["code"] == "method_already_linked"


def test_telegram_is_added_once_the_bot_confirms(api_client, phone_user):
    token = start_telegram(api_client)

    pending = api_client.get(build_status_url(token))
    confirm_login_request(token, TELEGRAM_ID)
    confirmed = api_client.get(build_status_url(token))
    repeated = api_client.get(build_status_url(token))

    assert pending.json() == {"status": "pending"}
    assert confirmed.status_code == 200
    assert confirmed.json()["status"] == "confirmed"
    assert confirmed.json()["is_telegram_linked"] is True
    phone_user.refresh_from_db()
    assert phone_user.telegram_id == TELEGRAM_ID
    assert repeated.status_code == 404


def test_somebody_else_cannot_read_the_request(api_client):
    token = start_telegram(api_client)
    confirm_login_request(token, TELEGRAM_ID)
    stranger = build_client(create_email_user())

    response = stranger.get(build_status_url(token))

    assert response.status_code == 404
    assert response.json()["code"] == "telegram_login_not_found"


def test_a_telegram_id_of_another_account_asks_for_a_merge(api_client):
    User.objects.create_user("holder", telegram_id=TELEGRAM_ID)
    token = start_telegram(api_client)
    confirm_login_request(token, TELEGRAM_ID)

    response = api_client.get(build_status_url(token))

    assert response.status_code == 409
    assert response.json()["code"] == "merge_required"


def test_a_link_request_never_signs_anyone_in(phone_user):
    token = start_login_request(linking_user=phone_user).token
    confirm_login_request(token, TELEGRAM_ID)

    with pytest.raises(TelegramLoginNotFoundError):
        read_login_result(token)
    response = APIClient().get(f"/api/auth/telegram/status/{token}/")

    assert response.status_code == 404
    assert not User.objects.filter(telegram_id=TELEGRAM_ID).exists()


# --- removing a login method ---


def test_a_login_method_can_be_removed_when_another_is_left(api_client, phone_user):
    phone_user.telegram_id = TELEGRAM_ID
    phone_user.save()

    response = api_client.delete(PHONE_URL)

    assert response.status_code == 200
    assert response.json()["phone"] is None
    phone_user.refresh_from_db()
    assert phone_user.phone is None
    assert phone_user.telegram_id == TELEGRAM_ID


def test_the_only_login_method_cannot_be_removed(api_client, phone_user):
    response = api_client.delete(PHONE_URL)

    assert response.status_code == 409
    assert response.json()["code"] == "last_login_method"
    phone_user.refresh_from_db()
    assert phone_user.phone == PHONE_NUMBER


def test_an_email_without_a_password_is_not_a_login_method():
    user = User.objects.create_user(
        "user",
        email=EMAIL,
        is_email_verified=True,
        phone=PHONE_NUMBER,
    )

    response = build_client(user).delete(PHONE_URL)

    assert response.status_code == 409
    assert response.json()["code"] == "last_login_method"


def test_an_unconfirmed_email_is_not_a_login_method():
    user = User.objects.create_user(
        "user",
        email=EMAIL,
        password=PASSWORD,
        telegram_id=TELEGRAM_ID,
    )

    response = build_client(user).delete(TELEGRAM_URL)

    assert response.status_code == 409


def test_an_email_can_be_removed_when_a_phone_is_left(api_client, phone_user):
    add_email(api_client)

    response = api_client.delete(EMAIL_URL)

    assert response.status_code == 200
    phone_user.refresh_from_db()
    assert phone_user.email is None
    assert phone_user.is_email_verified is False


def test_removing_a_method_the_account_does_not_have(api_client):
    response = api_client.delete(EMAIL_URL)

    assert response.status_code == 404
    assert response.json()["code"] == "method_not_linked"


# --- merging ---


def test_after_a_merge_both_fridges_are_there_and_the_other_account_is_locked_out(
    api_client, phone_user
):
    other = create_email_user()
    other_fridge = Fridge.objects.get(owner=other)
    other_access_token = str(AccessToken.for_user(other))
    asked = add_email(api_client)

    response = api_client.post(
        MERGE_URL,
        {"merge_token": asked.json()["merge_token"]},
        format="json",
    )

    assert response.status_code == 200
    assert response.json()["email"] == EMAIL
    phone_user.refresh_from_db()
    assert phone_user.check_password(OTHER_PASSWORD)
    visible = Fridge.objects.visible_to(phone_user)
    visible_ids = set(visible.values_list("pk", flat=True))
    assert other_fridge.pk in visible_ids
    assert Fridge.objects.get(pk=other_fridge.pk).owner == phone_user
    assert not User.objects.filter(pk=other.pk).exists()
    stranger = APIClient()
    stranger.credentials(HTTP_AUTHORIZATION=f"Bearer {other_access_token}")
    assert stranger.get("/api/me/").status_code == 401


def test_a_merge_brings_the_contacts_the_account_did_not_have(
    api_client, phone_user
):
    create_email_user(telegram_id=TELEGRAM_ID)
    token = start_telegram(api_client)
    confirm_login_request(token, TELEGRAM_ID)
    asked = api_client.get(build_status_url(token))

    response = api_client.post(
        MERGE_URL,
        {"merge_token": asked.json()["merge_token"]},
        format="json",
    )

    assert response.status_code == 200
    phone_user.refresh_from_db()
    assert phone_user.telegram_id == TELEGRAM_ID
    assert phone_user.email == EMAIL
    assert phone_user.phone == PHONE_NUMBER


def test_a_merged_email_without_a_password_needs_one(api_client, phone_user):
    create_email_user(password=None)
    asked = add_email(api_client)
    merge_token = asked.json()["merge_token"]

    missing = api_client.post(MERGE_URL, {"merge_token": merge_token}, format="json")
    weak = api_client.post(
        MERGE_URL,
        {"merge_token": merge_token, "password": "123"},
        format="json",
    )
    accepted = api_client.post(
        MERGE_URL,
        {"merge_token": merge_token, "password": PASSWORD},
        format="json",
    )

    assert missing.status_code == 400
    assert "password" in missing.json()["fields"]
    assert weak.status_code == 400
    assert "password" in weak.json()["fields"]
    assert accepted.status_code == 200
    phone_user.refresh_from_db()
    assert phone_user.check_password(PASSWORD)


def test_a_merge_token_works_once(api_client):
    create_email_user()
    merge_token = add_email(api_client).json()["merge_token"]
    body = {"merge_token": merge_token}

    first = api_client.post(MERGE_URL, body, format="json")
    second = api_client.post(MERGE_URL, body, format="json")

    assert first.status_code == 200
    assert second.status_code == 400
    assert second.json()["code"] == "merge_token_invalid"


def test_a_merge_token_of_another_user_is_refused(api_client):
    other = create_email_user()
    merge_token = add_email(api_client).json()["merge_token"]
    stranger = build_client(User.objects.create_user("stranger", telegram_id=555))

    response = stranger.post(MERGE_URL, {"merge_token": merge_token}, format="json")

    assert response.status_code == 400
    assert response.json()["code"] == "merge_token_invalid"
    assert User.objects.filter(pk=other.pk).exists()


def test_a_forged_merge_token_is_refused(api_client):
    create_email_user()
    merge_token = add_email(api_client).json()["merge_token"]

    response = api_client.post(
        MERGE_URL,
        {"merge_token": merge_token + "x"},
        format="json",
    )

    assert response.status_code == 400
    assert response.json()["code"] == "merge_token_invalid"


def test_an_old_merge_token_is_refused(api_client, monkeypatch):
    other = create_email_user()
    merge_token = add_email(api_client).json()["merge_token"]
    monkeypatch.setattr(linking, "MERGE_TOKEN_TTL_MINUTES", -1)

    response = api_client.post(MERGE_URL, {"merge_token": merge_token}, format="json")

    assert response.status_code == 400
    assert User.objects.filter(pk=other.pk).exists()


@pytest.mark.parametrize("fields", [{"is_staff": True}, {"is_active": False}])
def test_staff_and_disabled_accounts_cannot_be_merged(api_client, fields):
    other = create_email_user(**fields)

    response = add_email(api_client)

    assert response.status_code == 403
    assert response.json()["code"] == "merge_forbidden"
    assert User.objects.filter(pk=other.pk).exists()


def test_a_merge_is_refused_if_the_account_got_the_method_meanwhile(
    api_client, phone_user
):
    create_email_user()
    merge_token = add_email(api_client).json()["merge_token"]
    phone_user.email = "second@example.com"
    phone_user.save()

    response = api_client.post(MERGE_URL, {"merge_token": merge_token}, format="json")

    assert response.status_code == 409
    assert response.json()["code"] == "method_already_linked"
