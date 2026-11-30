"""Deleting an account for good.

The person proves they own the account first: a fresh code goes to a
contact of the account (a confirmed email, a phone or Telegram), and
``erase_account`` runs only after the code was accepted.

``erase_account`` hands every shared fridge over (``fridges.ownership``),
deletes the user, which removes their profile, recipes, food and water
logs, chef chats and notification settings, and then removes what points
at the person without a link to the user row: the one-time codes sent to
their contacts, the Telegram login requests of their Telegram account and
their refresh tokens. What the person added to fridges that others keep
(products, receipts, shopping lists) stays there without their name.
"""

from django.db import transaction
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken

from apps.accounts.models import OneTimeCode, TelegramLoginRequest
from apps.accounts.services.codes import normalize_target
from apps.accounts.services.linking import (
    EMAIL_METHOD,
    LOGIN_METHODS,
    PHONE_METHOD,
)
from apps.fridges.ownership import delete_account

DELETION_METHODS = LOGIN_METHODS


class AccountDeletionError(Exception):
    """Base class for every refusal to delete an account."""


class DeletionForbiddenError(AccountDeletionError):
    """The account is an administrator's: it is removed in the admin only."""


class DeletionMethodUnavailableError(AccountDeletionError):
    """The account has no such contact to send the code to."""


def check_can_delete(user):
    """Raise ``DeletionForbiddenError`` if the account may not be deleted here."""
    if user.is_staff or user.is_superuser:
        # Deleting the last administrator would lock everybody out of the admin.
        raise DeletionForbiddenError("An administrator account cannot be deleted.")


def read_deletion_target(user, method):
    """Return the normalized contact the code goes to, or raise.

    An email counts only when it is confirmed: an unconfirmed address
    proves nothing about the person.
    """
    if method == EMAIL_METHOD:
        value = user.email if user.is_email_verified else None
    elif method == PHONE_METHOD:
        value = user.phone
    else:
        value = user.telegram_id
    if value is None:
        raise DeletionMethodUnavailableError(method)
    return normalize_target(value)


def erase_account(user):
    """Delete the user and everything that is theirs; see the module text."""
    check_can_delete(user)
    code_targets = _read_code_targets(user)
    telegram_id = user.telegram_id
    with transaction.atomic():
        # The token rows would survive the user as rows without an owner.
        OutstandingToken.objects.filter(user=user).delete()
        delete_account(user)
        OneTimeCode.objects.filter(target__in=code_targets).delete()
        if telegram_id is not None:
            TelegramLoginRequest.objects.filter(telegram_id=telegram_id).delete()


def _read_code_targets(user):
    contacts = [user.email, user.phone, user.telegram_id]
    return [normalize_target(contact) for contact in contacts if contact is not None]
