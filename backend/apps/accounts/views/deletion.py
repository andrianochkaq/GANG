"""Download the data of the account, and delete the account.

Deleting takes two steps, both for the signed-in user. First a fresh code
is sent to an email, a phone or a Telegram account of the user; then the
code is sent back and the account is deleted for good (see
``services/account_deletion.py``). A code that was used for anything else
never works here: the purpose is part of what the code is checked against.
"""

import ipaddress
import math

from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from kombu.exceptions import OperationalError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import CodePurpose
from apps.accounts.serializers import (
    AccountDeletionCodeRequestSerializer,
    AccountDeletionSerializer,
    ApiErrorSerializer,
    PhoneCodeSentSerializer,
)
from apps.accounts.services.account_deletion import (
    DeletionForbiddenError,
    DeletionMethodUnavailableError,
    check_can_delete,
    erase_account,
    read_deletion_target,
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
from apps.accounts.services.export import build_account_export
from apps.accounts.services.linking import EMAIL_METHOD, PHONE_METHOD
from apps.accounts.tasks import send_account_deletion_code
from apps.accounts.telegram_bot import TelegramError, send_telegram_message
from apps.accounts.throttles import CodeIpThrottle
from apps.accounts.views.responses import (
    build_error_response,
    build_validation_error_response,
)
from core.sms import SmsError, send_sms

EXPORT_FILE_NAME = "freecook-data.json"


class AccountExportView(APIView):
    @extend_schema(
        responses={200: OpenApiTypes.OBJECT},
        summary="Download everything stored about the user as a JSON file",
    )
    def get(self, request):
        return Response(
            build_account_export(request.user),
            headers={
                "Content-Disposition": f'attachment; filename="{EXPORT_FILE_NAME}"',
            },
        )


class AccountDeletionCodeView(APIView):
    throttle_classes = [CodeIpThrottle]

    @extend_schema(
        request=AccountDeletionCodeRequestSerializer,
        responses={
            200: PhoneCodeSentSerializer,
            400: ApiErrorSerializer,
            403: ApiErrorSerializer,
            409: ApiErrorSerializer,
            429: ApiErrorSerializer,
            503: ApiErrorSerializer,
        },
        summary="Send a fresh code that confirms deleting the account",
    )
    def post(self, request):
        serializer = AccountDeletionCodeRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        method = serializer.validated_data["method"]
        try:
            check_can_delete(request.user)
            target = read_deletion_target(request.user, method)
        except DeletionForbiddenError:
            return _build_forbidden_response()
        except DeletionMethodUnavailableError:
            return _build_method_unavailable_response()
        try:
            code = issue_code(
                CodePurpose.ACCOUNT_DELETION,
                target,
                ip_address=_read_client_ip(request),
            )
        except (CodeResendTooSoonError, CodeRequestLimitError) as error:
            return _build_issue_error_response(error)
        error_response = _send_code(method, target, code)
        if error_response is not None:
            return error_response
        return Response({"resend_after_seconds": RESEND_COOLDOWN_SECONDS})


class AccountDeletionView(APIView):
    @extend_schema(
        request=AccountDeletionSerializer,
        responses={
            204: None,
            400: ApiErrorSerializer,
            403: ApiErrorSerializer,
            409: ApiErrorSerializer,
        },
        summary="Delete the account for good, with the code that was sent",
    )
    def post(self, request):
        serializer = AccountDeletionSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        data = serializer.validated_data
        try:
            check_can_delete(request.user)
            target = read_deletion_target(request.user, data["method"])
        except DeletionForbiddenError:
            return _build_forbidden_response()
        except DeletionMethodUnavailableError:
            return _build_method_unavailable_response()
        error_response = _check_code(target, data["code"])
        if error_response is not None:
            return error_response
        erase_account(request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


def _send_code(method, target, code):
    """Send the code; return an error response if it could not be sent."""
    if method == EMAIL_METHOD:
        try:
            send_account_deletion_code.delay(target, code)
        except OperationalError:
            return build_error_response(
                "email_unavailable",
                "Не вдалося надіслати лист. Спробуйте трохи пізніше.",
                status.HTTP_503_SERVICE_UNAVAILABLE,
            )
    elif method == PHONE_METHOD:
        try:
            send_sms(target, _build_code_text(code))
        except SmsError:
            return build_error_response(
                "sms_unavailable",
                "Не вдалося надіслати SMS. Спробуйте трохи пізніше.",
                status.HTTP_503_SERVICE_UNAVAILABLE,
            )
    else:
        try:
            send_telegram_message(int(target), _build_code_text(code))
        except TelegramError:
            return build_error_response(
                "telegram_unavailable",
                "Не вдалося надіслати повідомлення в Telegram. "
                "Спробуйте трохи пізніше.",
                status.HTTP_503_SERVICE_UNAVAILABLE,
            )
    return None


def _check_code(target, code):
    """Spend the code; return an error response if it is not accepted."""
    try:
        verify_code(CodePurpose.ACCOUNT_DELETION, target, code)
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
    return (
        f"FreeCook: код для видалення облікового запису {code}. "
        f"Діє {CODE_TTL_MINUTES} хв."
    )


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


def _build_forbidden_response():
    return build_error_response(
        "account_deletion_forbidden",
        "Обліковий запис адміністратора не можна видалити тут.",
        status.HTTP_403_FORBIDDEN,
    )


def _build_method_unavailable_response():
    return build_error_response(
        "method_not_linked",
        "Цього способу підтвердження немає у вашому обліковому записі.",
        status.HTTP_409_CONFLICT,
    )


def _read_client_ip(request):
    # The same address the throttles use, so both limits see one client.
    identity = CodeIpThrottle().get_ident(request)
    try:
        return str(ipaddress.ip_address(identity))
    except ValueError:
        return None
