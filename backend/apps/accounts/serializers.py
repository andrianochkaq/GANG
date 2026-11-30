"""Serializers of the accounts API."""

from decimal import Decimal

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import timezone
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.accounts.models import User, UserProfile
from apps.accounts.services.codes import CODE_LENGTH
from apps.accounts.validators import normalize_phone_number
from apps.nutrition.services import apply_automatic_goals


class PhoneCodeRequestSerializer(serializers.Serializer):
    """The phone number a login code is requested for."""

    phone = serializers.CharField(max_length=32)

    def validate_phone(self, value):
        try:
            return normalize_phone_number(value)
        except DjangoValidationError as error:
            raise serializers.ValidationError(
                error.messages[0],
                code=error.code,
            ) from error


class PhoneLoginSerializer(PhoneCodeRequestSerializer):
    """A phone number and the code that was sent to it. No password."""

    code = serializers.RegexField(
        regex=rf"^[0-9]{{{CODE_LENGTH}}}$",
        error_messages={"invalid": f"Введіть код із {CODE_LENGTH} цифр."},
    )


class PhoneCodeSentSerializer(serializers.Serializer):
    resend_after_seconds = serializers.IntegerField()


class PhoneLoginResultSerializer(serializers.Serializer):
    refresh = serializers.CharField()
    access = serializers.CharField()
    is_new_user = serializers.BooleanField()


class EmailCodeRequestSerializer(serializers.Serializer):
    """The email a confirmation code is requested for."""

    email = serializers.EmailField(max_length=254)

    def validate_email(self, value):
        return value.strip().lower()


class EmailRegisterSerializer(EmailCodeRequestSerializer):
    """An email and a password. The password goes through Django validators."""

    password = serializers.CharField(
        max_length=128,
        write_only=True,
        trim_whitespace=False,
    )

    def validate(self, attrs):
        # The user is not saved: the similarity validator only reads it.
        candidate = User(email=attrs["email"])
        try:
            validate_password(attrs["password"], user=candidate)
        except DjangoValidationError as error:
            raise serializers.ValidationError(
                {"password": list(error.messages)},
            ) from error
        return attrs


class EmailLoginSerializer(EmailCodeRequestSerializer):
    """An email and a password. They are checked by the view, not here."""

    password = serializers.CharField(
        max_length=128,
        write_only=True,
        trim_whitespace=False,
    )


class EmailVerifySerializer(EmailCodeRequestSerializer):
    """An email and the code that was sent to it."""

    code = serializers.RegexField(
        regex=rf"^[0-9]{{{CODE_LENGTH}}}$",
        error_messages={"invalid": f"Введіть код із {CODE_LENGTH} цифр."},
    )


class EmailCodeSentSerializer(serializers.Serializer):
    resend_after_seconds = serializers.IntegerField()


class EmailLoginResultSerializer(serializers.Serializer):
    refresh = serializers.CharField()
    access = serializers.CharField()
    is_new_user = serializers.BooleanField()


class RefreshTokenSerializer(serializers.Serializer):
    """The refresh token a session is renewed or ended with."""

    refresh = serializers.CharField()


class SessionRefreshResultSerializer(serializers.Serializer):
    """A new pair. The refresh token sent in is revoked."""

    refresh = serializers.CharField()
    access = serializers.CharField()


class CurrentUserSerializer(serializers.ModelSerializer):
    """The signed-in user. Contacts are read-only: they change by login."""

    is_telegram_linked = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "phone",
            "is_telegram_linked",
            "is_email_verified",
            "name",
            "nickname",
            "gender",
            "theme_color",
            "is_onboarding_done",
        ]
        read_only_fields = [
            "id",
            "email",
            "phone",
            "is_telegram_linked",
            "is_email_verified",
        ]

    @extend_schema_field(serializers.BooleanField())
    def get_is_telegram_linked(self, user):
        return user.telegram_id is not None


MIN_BIRTH_YEAR = 1900


class ProfileSerializer(serializers.ModelSerializer):
    """Body measurements and the water and calorie settings.

    ``gender`` is read-only here: it changes in ``/api/me/`` and is the
    sex of the calorie formula. Measurements and calorie goals may be
    cleared with ``null``. Water or calories turned off keep their goals.
    In automatic mode the goals are worked out from the measurements.
    """

    gender = serializers.CharField(source="user.gender", read_only=True)

    class Meta:
        model = UserProfile
        fields = [
            "gender",
            "weight_kg",
            "height_cm",
            "birth_year",
            "activity_level",
            "goal",
            "is_water_enabled",
            "water_goal_ml",
            "water_mode",
            "water_active_from",
            "water_active_until",
            "has_water_in_header",
            "is_calories_enabled",
            "calories_mode",
            "kcal_goal",
            "protein_goal_g",
            "fat_goal_g",
            "carbs_goal_g",
        ]
        extra_kwargs = {
            "weight_kg": {"min_value": Decimal("20"), "max_value": Decimal("500")},
            "height_cm": {"min_value": 50, "max_value": 260},
            "water_goal_ml": {"min_value": 500, "max_value": 10000},
            "water_active_from": {"format": "%H:%M"},
            "water_active_until": {"format": "%H:%M"},
            "kcal_goal": {"min_value": 500, "max_value": 10000},
            "protein_goal_g": {"min_value": 0, "max_value": 1000},
            "fat_goal_g": {"min_value": 0, "max_value": 1000},
            "carbs_goal_g": {"min_value": 0, "max_value": 1000},
        }

    def update(self, instance, validated_data):
        """Save the changes, then work out the goals that are automatic.

        An automatic goal always follows the measurements, so a value typed
        for it in the same request is replaced. A manual goal is kept.
        """
        for field_name, value in validated_data.items():
            setattr(instance, field_name, value)
        apply_automatic_goals(instance)
        instance.save()
        return instance

    def validate_birth_year(self, value):
        if value is None:
            return value
        if not MIN_BIRTH_YEAR <= value <= timezone.localdate().year:
            raise serializers.ValidationError("Вкажіть правильний рік народження.")
        return value

    def validate(self, attrs):
        active_from = attrs.get("water_active_from", self.instance.water_active_from)
        active_until = attrs.get("water_active_until", self.instance.water_active_until)
        if active_from >= active_until:
            raise serializers.ValidationError(
                {"water_active_until": ["Кінець має бути пізніше за початок."]}
            )
        return attrs


class PasswordForgotSerializer(EmailCodeRequestSerializer):
    """The email of the account whose password is forgotten."""


class PasswordResetSerializer(serializers.Serializer):
    """The parts of the emailed link and the new password.

    The password goes through Django validators in the view, because the
    similarity check needs the user the link belongs to.
    """

    uid = serializers.CharField(max_length=64)
    token = serializers.CharField(max_length=128)
    password = serializers.CharField(
        max_length=128,
        write_only=True,
        trim_whitespace=False,
    )


class PasswordMessageSerializer(serializers.Serializer):
    detail = serializers.CharField()


class TelegramLoginStartedSerializer(serializers.Serializer):
    token = serializers.CharField()
    deep_link = serializers.URLField()
    expires_in_seconds = serializers.IntegerField()
    poll_interval_seconds = serializers.IntegerField()


class TelegramLoginStatusSerializer(serializers.Serializer):
    """``pending`` until confirmed; then the same body as a phone login."""

    status = serializers.ChoiceField(choices=["pending", "confirmed"])
    refresh = serializers.CharField(required=False)
    access = serializers.CharField(required=False)
    is_new_user = serializers.BooleanField(required=False)


class LinkEmailCodeRequestSerializer(EmailRegisterSerializer):
    """The email to add and the password it will sign in with."""


class LinkEmailSerializer(LinkEmailCodeRequestSerializer):
    """The email, its password and the code that was sent to the email."""

    code = serializers.RegexField(
        regex=rf"^[0-9]{{{CODE_LENGTH}}}$",
        error_messages={"invalid": f"Введіть код із {CODE_LENGTH} цифр."},
    )


class MergeSerializer(serializers.Serializer):
    """The token of an agreed merge; a password only for a new email login."""

    merge_token = serializers.CharField(max_length=1024)
    password = serializers.CharField(
        max_length=128,
        write_only=True,
        required=False,
        trim_whitespace=False,
    )


class TelegramLinkStatusSerializer(serializers.Serializer):
    """``pending`` until confirmed; then the account with Telegram added."""

    status = serializers.ChoiceField(choices=["pending", "confirmed"])


class MergeRequiredSerializer(serializers.Serializer):
    """The contact belongs to another account; the token agrees to merge."""

    code = serializers.CharField()
    detail = serializers.CharField()
    merge_token = serializers.CharField()
    expires_in_seconds = serializers.IntegerField()


class AccountDeletionCodeRequestSerializer(serializers.Serializer):
    """Where the code that confirms deleting the account is sent."""

    method = serializers.ChoiceField(choices=["email", "phone", "telegram"])


class AccountDeletionSerializer(AccountDeletionCodeRequestSerializer):
    """The way the code was sent and the code itself."""

    code = serializers.RegexField(
        regex=rf"^[0-9]{{{CODE_LENGTH}}}$",
        error_messages={"invalid": f"Введіть код із {CODE_LENGTH} цифр."},
    )


class ApiErrorSerializer(serializers.Serializer):
    """The error body every endpoint returns (docs/architecture.md, 5.4)."""

    code = serializers.CharField()
    detail = serializers.CharField()
    fields = serializers.DictField(
        child=serializers.ListField(child=serializers.CharField()),
    )
