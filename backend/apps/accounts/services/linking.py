"""Adding an email, a phone or a Telegram account to a signed-in user.

Each person has at most one of each. The person proves they own the
contact first (a code or the bot); only then is it added. If the contact
already belongs to another account, nothing is added: ``link_contact``
raises ``ContactTakenError`` and the person may agree to merge the two
accounts. The agreement is a signed, short-lived token that names both
accounts and the contact, so it needs no table.

A login method is a way of signing in that works right now: a phone, a
Telegram account, or a confirmed email together with a password. The last
one cannot be removed.
"""

from django.core import signing
from django.db import IntegrityError, transaction

from apps.accounts.models import User
from apps.accounts.services.email_accounts import find_user_by_email

EMAIL_METHOD = "email"
PHONE_METHOD = "phone"
TELEGRAM_METHOD = "telegram"
LOGIN_METHODS = (EMAIL_METHOD, PHONE_METHOD, TELEGRAM_METHOD)

MERGE_TOKEN_TTL_MINUTES = 10
_MERGE_TOKEN_SALT = "apps.accounts.services.linking.merge"


class LinkingError(Exception):
    """Base class for every refusal to add or remove a login method."""


class MethodAlreadyLinkedError(LinkingError):
    """The account already has an email, a phone or a Telegram account."""


class ContactTakenError(LinkingError):
    """The contact belongs to another account; merging is the way forward."""

    def __init__(self, other_user, method, value):
        super().__init__("The contact belongs to another account.")
        self.other_user = other_user
        self.method = method
        self.value = value


class MethodNotLinkedError(LinkingError):
    """The account has nothing to remove for this method."""


class LastLoginMethodError(LinkingError):
    """Removing the method would leave no way to sign in."""


class MergeTokenInvalidError(LinkingError):
    """The merge token is wrong, expired, or no longer matches the data."""


def link_contact(user, method, value, password=None):
    """Add a proven contact to the user, or raise a ``LinkingError``.

    ``value`` is the normalized email, phone number or Telegram id. A new
    email is confirmed at once, because the code proved it, and gets the
    password. An email that someone started to sign up with but never
    confirmed is not a claim: that unused sign-up is removed.
    """
    with transaction.atomic():
        user = User.objects.select_for_update().get(pk=user.pk)
        if _read_contact(user, method) is not None:
            raise MethodAlreadyLinkedError(method)
        holder = find_holder(method, value)
        if holder is not None and holder.pk != user.pk:
            if not _is_unconfirmed_sign_up(holder, method):
                raise ContactTakenError(holder, method, value)
            holder.delete()
        _write_contact(user, method, value, password)
        try:
            with transaction.atomic():
                user.save()
        except IntegrityError:
            # Somebody took the contact between the lookup and the save.
            holder = find_holder(method, value)
            if holder is None:
                raise
            raise ContactTakenError(holder, method, value) from None
    return user


def find_holder(method, value):
    """Return the account that has this contact, or ``None``."""
    if method == EMAIL_METHOD:
        return find_user_by_email(value)
    if method == PHONE_METHOD:
        return User.objects.filter(phone=value).first()
    return User.objects.filter(telegram_id=value).first()


def count_login_methods(user):
    """Return how many ways of signing in the user has."""
    return len(list_login_methods(user))


def list_login_methods(user):
    """Return the methods the user can sign in with right now."""
    methods = []
    has_working_email = user.email is not None and user.is_email_verified
    if has_working_email and user.has_usable_password():
        methods.append(EMAIL_METHOD)
    if user.phone is not None:
        methods.append(PHONE_METHOD)
    if user.telegram_id is not None:
        methods.append(TELEGRAM_METHOD)
    return methods


def remove_contact(user, method):
    """Remove an email, a phone or a Telegram account from the user.

    The last login method stays: ``LastLoginMethodError`` is raised.
    """
    with transaction.atomic():
        user = User.objects.select_for_update().get(pk=user.pk)
        if _read_contact(user, method) is None:
            raise MethodNotLinkedError(method)
        remaining = [name for name in list_login_methods(user) if name != method]
        if not remaining:
            raise LastLoginMethodError(method)
        if method == EMAIL_METHOD:
            user.email = None
            user.is_email_verified = False
        elif method == PHONE_METHOD:
            user.phone = None
        else:
            user.telegram_id = None
        user.save()
    return user


def build_merge_token(user, other_user, method, value):
    """Return a token that lets ``user`` merge ``other_user`` into themselves."""
    return signing.dumps(
        {
            "target": str(user.pk),
            "source": str(other_user.pk),
            "method": method,
            "value": str(value),
        },
        salt=_MERGE_TOKEN_SALT,
    )


def read_merge_token(token, user):
    """Return ``(source_user, method)`` if the token is still good.

    It is good when it was made for this user, is younger than
    ``MERGE_TOKEN_TTL_MINUTES``, and the other account still holds the
    contact. After a merge the other account is gone, so a token works once.
    """
    try:
        payload = signing.loads(
            token,
            salt=_MERGE_TOKEN_SALT,
            max_age=MERGE_TOKEN_TTL_MINUTES * 60,
        )
        method = payload["method"]
        value = payload["value"]
        is_for_user = payload["target"] == str(user.pk)
        source_id = payload["source"]
    except (signing.BadSignature, KeyError, TypeError):
        raise MergeTokenInvalidError() from None
    if not is_for_user or method not in LOGIN_METHODS:
        raise MergeTokenInvalidError()
    holder = find_holder(method, value)
    if holder is None or str(holder.pk) != source_id:
        raise MergeTokenInvalidError()
    if _read_contact(user, method) is not None:
        raise MethodAlreadyLinkedError(method)
    if method == EMAIL_METHOD and not holder.is_email_verified:
        raise MergeTokenInvalidError()
    return holder, method


def _read_contact(user, method):
    if method == EMAIL_METHOD:
        return user.email
    if method == PHONE_METHOD:
        return user.phone
    return user.telegram_id


def _write_contact(user, method, value, password):
    if method == EMAIL_METHOD:
        user.email = value
        user.is_email_verified = True
        if password:
            user.set_password(password)
    elif method == PHONE_METHOD:
        user.phone = value
    else:
        user.telegram_id = int(value)


def _is_unconfirmed_sign_up(holder, method):
    # Only the email flow can leave an account behind without a proof of
    # ownership, and such an account has never been signed in to.
    return (
        method == EMAIL_METHOD
        and not holder.is_email_verified
        and holder.phone is None
        and holder.telegram_id is None
    )
