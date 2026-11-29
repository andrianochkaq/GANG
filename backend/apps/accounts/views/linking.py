"""Add an email, a phone or a Telegram account to the signed-in user.

Every method is proved first: a code from a letter, a code by SMS, or a
confirmation in the bot. If the contact already belongs to another
account the answer is ``merge_required`` with a token; sending that token
to ``/api/me/merge/`` moves the data of the other account to this one and
deletes the other account. The last way of signing in cannot be removed.
"""

import ipaddress
import math

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from drf_spectacular.utils import extend_schema
from kombu.exceptions import OperationalError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import CodePurpose
from apps.accounts.serializers import (
    ApiErrorSerializer,
    CurrentUserSerializer,
    EmailCodeSentSerializer,
    LinkEmailCodeRequestSerializer,
    LinkEmailSerializer,
    MergeRequiredSerializer,
    MergeSerializer,
    PhoneCodeRequestSerializer,
    PhoneCodeSentSerializer,
    PhoneLoginSerializer,
    TelegramLinkStatusSerializer,
    TelegramLoginStartedSerializer,
)
from apps.accounts.services.codes import (
    CODE_TTL_MINUTES,
    RESEND_COOLDOWN_SECONDS,
    CodeAttemptsExceededError,
    CodeExpiredError,
    CodeInvalidError,
    CodeRequestLimitError,
    CodeResendTooSoonError,
    issue_code,
    verify_code,
)
from apps.accounts.services.linking import (
    EMAIL_METHOD,
    MERGE_TOKEN_TTL_MINUTES,
    PHONE_METHOD,
    TELEGRAM_METHOD,
    ContactTakenError,
    LastLoginMethodError,
    MergeTokenInvalidError,
    MethodAlreadyLinkedError,
    MethodNotLinkedError,
    build_merge_token,
    link_contact,
    read_merge_token,
    remove_contact,
)
from apps.accounts.services.merge import (
    MergeForbiddenError,
    check_can_merge,
    merge_accounts,
)
from apps.accounts.services.telegram_login import (
    LOGIN_TTL_MINUTES,
    TelegramLoginExpiredError,
    TelegramLoginNotFoundError,
    read_link_result,
    start_login_request,
)
from apps.accounts.tasks import send_email_code
from apps.accounts.throttles import (
    CodeIpThrottle,
    CodeTargetThrottle,
    TelegramStartThrottle,
)
from apps.accounts.views.responses import (
    build_error_response,
    build_validation_error_response,
)
from apps.accounts.views.telegram import POLL_INTERVAL_SECONDS
from core.sms import SmsError, send_sms


class EmailLinkCodeView(APIView):
    throttle_classes = [CodeIpThrottle, CodeTargetThrottle]

    @extend_schema(
        request=LinkEmailCodeRequestSerializer,
        responses={
            200: EmailCodeSentSerializer,
            400: ApiErrorSerializer,
            409: ApiErrorSerializer,
            429: ApiErrorSerializer,
            503: ApiErrorSerializer,
        },
        summary="Send a code to an email the user wants to add",
    )
    def post(self, request):
        serializer = LinkEmailCodeRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        if request.user.email is not None:
            return _build_already_linked_response()
        email = serializer.validated_data["email"]
        try:
            code = issue_code(
                CodePurpose.EMAIL_LINK,
                email,
                ip_address=_read_client_ip(request),
            )
        except (CodeResendTooSoonError, CodeRequestLimitError) as error:
            return _build_issue_error_response(error)
        try:
            send_email_code.delay(email, code)
        except OperationalError:
            return build_error_response(
                "email_unavailable",
                "Не вдалося надіслати лист. Спробуйте трохи пізніше.",
                status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        # The same answer for a free email and for one that belongs to
        # another account: nobody learns who has an account.
        return Response({"resend_after_seconds": RESEND_COOLDOWN_SECONDS})


class EmailLinkView(APIView):
    @extend_schema(
        request=LinkEmailSerializer,
        responses={
            200: CurrentUserSerializer,
            400: ApiErrorSerializer,
            403: ApiErrorSerializer,
            409: MergeRequiredSerializer,
        },
        summary="Add an email with its password; the code proves the email",
    )
    def post(self, request):
        serializer = LinkEmailSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        data = serializer.validated_data
        error_response = _check_code(
            CodePurpose.EMAIL_LINK,
            data["email"],
            data["code"],
        )
        if error_response is not None:
            return error_response
        return _link(request, EMAIL_METHOD, data["email"], data["password"])

    @extend_schema(
        request=None,
        responses={
            200: CurrentUserSerializer,
            404: ApiErrorSerializer,
            409: ApiErrorSerializer,
        },
        summary="Remove the email, unless it is the last way to sign in",
    )
    def delete(self, request):
        return _remove(request, EMAIL_METHOD)


class PhoneLinkCodeView(APIView):
    throttle_classes = [CodeIpThrottle, CodeTargetThrottle]

    @extend_schema(
        request=PhoneCodeRequestSerializer,
        responses={
            200: PhoneCodeSentSerializer,
            400: ApiErrorSerializer,
            409: ApiErrorSerializer,
            429: ApiErrorSerializer,
            503: ApiErrorSerializer,
        },
        summary="Send an SMS code to a phone the user wants to add",
    )
    def post(self, request):
        serializer = PhoneCodeRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        if request.user.phone is not None:
            return _build_already_linked_response()
        phone = serializer.validated_data["phone"]
        try:
            code = issue_code(
                CodePurpose.PHONE_LINK,
                phone,
                ip_address=_read_client_ip(request),
            )
        except (CodeResendTooSoonError, CodeRequestLimitError) as error:
            return _build_issue_error_response(error)
        try:
            send_sms(phone, _build_code_text(code))
        except SmsError:
            return build_error_response(
                "sms_unavailable",
                "Не вдалося надіслати SMS. Спробуйте трохи пізніше.",
                status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response({"resend_after_seconds": RESEND_COOLDOWN_SECONDS})


class PhoneLinkView(APIView):
    @extend_schema(
        request=PhoneLoginSerializer,
        responses={
            200: CurrentUserSerializer,
            400: ApiErrorSerializer,
            403: ApiErrorSerializer,
            409: MergeRequiredSerializer,
        },
        summary="Add a phone number; the SMS code proves it",
    )
    def post(self, request):
        serializer = PhoneLoginSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        data = serializer.validated_data
        error_response = _check_code(
            CodePurpose.PHONE_LINK,
            data["phone"],
            data["code"],
        )
        if error_response is not None:
            return error_response
        return _link(request, PHONE_METHOD, data["phone"])

    @extend_schema(
        request=None,
        responses={
            200: CurrentUserSerializer,
            404: ApiErrorSerializer,
            409: ApiErrorSerializer,
        },
        summary="Remove the phone, unless it is the last way to sign in",
    )
    def delete(self, request):
        return _remove(request, PHONE_METHOD)


class TelegramLinkStartView(APIView):
    throttle_classes = [TelegramStartThrottle]

    @extend_schema(
        request=None,
        responses={
            200: TelegramLoginStartedSerializer,
            409: ApiErrorSerializer,
            429: ApiErrorSerializer,
            503: ApiErrorSerializer,
        },
        summary="Start adding Telegram through the bot",
    )
    def post(self, request):
        bot_username = settings.TELEGRAM_BOT_USERNAME
        if not bot_username:
            return build_error_response(
                "telegram_unavailable",
                "Telegram тимчасово недоступний.",
                status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        if request.user.telegram_id is not None:
            return _build_already_linked_response()
        link_request = start_login_request(linking_user=request.user)
        return Response(
            {
                "token": link_request.token,
                "deep_link": f"https://t.me/{bot_username}?start={link_request.token}",
                "expires_in_seconds": LOGIN_TTL_MINUTES * 60,
                "poll_interval_seconds": POLL_INTERVAL_SECONDS,
            }
        )


class TelegramLinkStatusView(APIView):
    @extend_schema(
        responses={
            200: TelegramLinkStatusSerializer,
            404: ApiErrorSerializer,
            409: MergeRequiredSerializer,
            410: ApiErrorSerializer,
        },
        summary="Poll adding Telegram; the account is returned once",
    )
    def get(self, request, token):
        try:
            telegram_id = read_link_result(token, request.user)
        except TelegramLoginNotFoundError:
            return build_error_response(
                "telegram_login_not_found",
                "Запит не знайдено. Спробуйте ще раз.",
                status.HTTP_404_NOT_FOUND,
            )
        except TelegramLoginExpiredError:
            return build_error_response(
                "telegram_login_expired",
                f"Запит діє {LOGIN_TTL_MINUTES} хв і вже не дійсний. Спробуйте ще раз.",
                status.HTTP_410_GONE,
            )
        if telegram_id is None:
            return Response({"status": "pending"})
        response = _link(request, TELEGRAM_METHOD, telegram_id)
        if response.status_code == status.HTTP_200_OK:
            response.data["status"] = "confirmed"
        return response


class TelegramLinkView(APIView):
    @extend_schema(
        request=None,
        responses={
            200: CurrentUserSerializer,
            404: ApiErrorSerializer,
            409: ApiErrorSerializer,
        },
        summary="Remove Telegram, unless it is the last way to sign in",
    )
    def delete(self, request):
        return _remove(request, TELEGRAM_METHOD)


class MergeView(APIView):
    @extend_schema(
        request=MergeSerializer,
        responses={
            200: CurrentUserSerializer,
            400: ApiErrorSerializer,
            403: ApiErrorSerializer,
            409: ApiErrorSerializer,
        },
        summary="Merge the other account into this one and delete it",
    )
    def post(self, request):
        serializer = MergeSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        user = request.user
        try:
            source, method = read_merge_token(
                serializer.validated_data["merge_token"],
                user,
            )
        except MergeTokenInvalidError:
            return build_error_response(
                "merge_token_invalid",
                "Запит на об’єднання застарів або не дійсний. Додайте контакт ще раз.",
                status.HTTP_400_BAD_REQUEST,
            )
        except MethodAlreadyLinkedError:
            return _build_already_linked_response()
        password = serializer.validated_data.get("password")
        is_password_needed = (
            method == EMAIL_METHOD
            and not user.has_usable_password()
            and not source.has_usable_password()
        )
        if is_password_needed:
            error_response = _validate_new_password(user, password)
            if error_response is not None:
                return error_response
        try:
            with transaction.atomic():
                merge_accounts(user, source)
                if is_password_needed:
                    user.set_password(password)
                    user.save(update_fields=["password"])
        except MergeForbiddenError:
            return _build_merge_forbidden_response()
        return Response(CurrentUserSerializer(user).data)


def _link(request, method, value, password=None):
    try:
        user = link_contact(request.user, method, value, password)
    except MethodAlreadyLinkedError:
        return _build_already_linked_response()
    except ContactTakenError as error:
        try:
            check_can_merge(request.user, error.other_user)
        except MergeForbiddenError:
            return _build_merge_forbidden_response()
        return build_error_response(
            "merge_required",
            "Цей контакт уже є в іншому обліковому записі. Ви можете їх об’єднати: "
            "усі дані перейдуть сюди, а інший обліковий запис буде видалено.",
            status.HTTP_409_CONFLICT,
            merge_token=build_merge_token(
                request.user,
                error.other_user,
                error.method,
                error.value,
            ),
            expires_in_seconds=MERGE_TOKEN_TTL_MINUTES * 60,
        )
    return Response(CurrentUserSerializer(user).data)


def _remove(request, method):
    try:
        user = remove_contact(request.user, method)
    except MethodNotLinkedError:
        return build_error_response(
            "method_not_linked",
            "Цього способу входу немає у вашому обліковому записі.",
            status.HTTP_404_NOT_FOUND,
        )
    except LastLoginMethodError:
        return build_error_response(
            "last_login_method",
            "Це єдиний спосіб входу. Спочатку додайте інший.",
            status.HTTP_409_CONFLICT,
        )
    return Response(CurrentUserSerializer(user).data)


def _validate_new_password(user, password):
    """Return an error response if the password is missing or too weak."""
    if not password:
        messages = ["Вкажіть пароль для входу за email."]
    else:
        try:
            validate_password(password, user=user)
        except DjangoValidationError as error:
            messages = list(error.messages)
        else:
            return None
    response = build_error_response(
        "validation_error",
        "Перевірте введені дані.",
        status.HTTP_400_BAD_REQUEST,
    )
    response.data["fields"] = {"password": messages}
    return response


def _check_code(purpose, target, code):
    """Spend the code; return an error response if it is not accepted."""
    try:
        verify_code(purpose, target, code)
    except CodeInvalidError as error:
        return build_error_response(
            "code_invalid",
            f"Код не підходить. Залишилось спроб: {error.attempts_left}.",
            status.HTTP_400_BAD_REQUEST,
            attempts_left=error.attempts_left,
        )
    except CodeExpiredError:
        return build_error_response(
            "code_expired",
            f"Код діє {CODE_TTL_MINUTES} хв і вже не дійсний. Запросіть новий.",
            status.HTTP_400_BAD_REQUEST,
        )
    except CodeAttemptsExceededError:
        return build_error_response(
            "code_attempts_exceeded",
            "Забагато хибних спроб. Запросіть новий код.",
            status.HTTP_400_BAD_REQUEST,
        )
    return None


def _build_code_text(code):
    return f"FreeCook: код підтвердження {code}. Діє {CODE_TTL_MINUTES} хв."


def _build_issue_error_response(error):
    if isinstance(error, CodeResendTooSoonError):
        return build_error_response(
            "code_resend_too_soon",
            f"Новий код можна запросити через {error.retry_after_seconds} с.",
            status.HTTP_429_TOO_MANY_REQUESTS,
            retry_after_seconds=error.retry_after_seconds,
        )
    minutes = math.ceil(error.retry_after_seconds / 60)
    return build_error_response(
        "code_request_limit",
        f"Забагато запитів коду. Спробуйте через {minutes} хв.",
        status.HTTP_429_TOO_MANY_REQUESTS,
        retry_after_seconds=error.retry_after_seconds,
    )


def _build_already_linked_response():
    return build_error_response(
        "method_already_linked",
        "Цей спосіб входу вже додано до вашого облікового запису.",
        status.HTTP_409_CONFLICT,
    )


def _build_merge_forbidden_response():
    return build_error_response(
        "merge_forbidden",
        "Цей обліковий запис не можна об’єднати.",
        status.HTTP_403_FORBIDDEN,
    )


def _read_client_ip(request):
    # The same address the throttles use, so both limits see one client.
    identity = CodeIpThrottle().get_ident(request)
    try:
        return str(ipaddress.ip_address(identity))
    except ValueError:
        return None
