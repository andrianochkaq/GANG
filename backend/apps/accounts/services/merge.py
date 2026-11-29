"""Merging one account into another.

``merge_accounts(target, source)`` moves everything the person did under
``source`` to ``target`` and deletes ``source``. The accounts app moves
what it owns (the profile, the nickname-free user settings and the
contacts). Every other app that keeps data per user registers a handler
for its own data, usually from ``AppConfig.ready``::

    register_merge_handler(merge_fridge_data)

A handler is called as ``handler(target, source)`` inside the merge
transaction, before ``source`` is deleted. It must move or drop every row
that points at ``source``, because the deletion would remove whatever is
left. A handler that raises cancels the whole merge: nothing is moved.
"""

from django.db import transaction

from apps.accounts.models import Gender, ThemeColor, User, UserProfile

# Handlers run in the order they were registered.
_merge_handlers = []


class MergeError(Exception):
    """Base class for every refusal to merge two accounts."""


class MergeForbiddenError(MergeError):
    """The account to merge away is staff, disabled, or the same account."""


def register_merge_handler(handler):
    """Add ``handler(target, source)`` to the merge; return it.

    Registering the same function twice has no effect, so a repeated
    ``AppConfig.ready`` cannot move data twice.
    """
    if handler not in _merge_handlers:
        _merge_handlers.append(handler)
    return handler


def get_merge_handlers():
    """Return the registered handlers, in the order they run."""
    return tuple(_merge_handlers)


def check_can_merge(target, source):
    """Raise ``MergeForbiddenError`` if ``source`` may not be merged away."""
    if target.pk == source.pk:
        raise MergeForbiddenError("An account cannot be merged into itself.")
    if source.is_staff or source.is_superuser:
        # Merging would let a regular account swallow an administrator.
        raise MergeForbiddenError("A staff account cannot be merged away.")
    if not source.is_active:
        # A disabled account must stay disabled, not be washed into another.
        raise MergeForbiddenError("A disabled account cannot be merged away.")


def merge_accounts(target, source):
    """Move all data of ``source`` to ``target`` and delete ``source``.

    The contacts (email, phone, Telegram) that ``target`` does not have
    yet move too, so every way of signing in to ``source`` now opens
    ``target``. A confirmed email brings its password along when
    ``target`` has none. ``target`` keeps its own name, gender and colour
    unless they are still unset.
    """
    check_can_merge(target, source)
    with transaction.atomic():
        # Locked in one order, so two merges cannot wait for each other.
        list(
            User.objects.select_for_update()
            .filter(pk__in=[target.pk, source.pk])
            .order_by("pk")
        )
        for handler in _merge_handlers:
            handler(target, source)
        merge_one_to_one_row(UserProfile, target, source)
        carried = _read_carried_contacts(target, source)
        _fill_unset_settings(target, source)
        # The contacts are unique, so ``source`` goes before ``target`` takes
        # them. Everything that mattered has been moved by now.
        source.delete()
        for field_name, value in carried.items():
            setattr(target, field_name, value)
        target.save(update_fields=sorted({"last_fridge", *_SETTING_FIELDS, *carried}))


def merge_one_to_one_row(model, target, source):
    """Keep one row per user for a model with a one-to-one ``user`` field.

    The row of ``target`` stays when the person ever changed it. A row
    that still holds only defaults is replaced by the row of ``source``,
    so a profile made empty on the first read does not hide a real one.
    The row of ``source`` that is not kept is deleted with ``source``.
    """
    source_row = model.objects.filter(user=source).first()
    if source_row is None:
        return
    target_row = model.objects.filter(user=target).first()
    if target_row is not None:
        if not _has_only_defaults(target_row):
            return
        target_row.delete()
    source_row.user = target
    source_row.save(update_fields=["user"])


_SETTING_FIELDS = ("name", "gender", "theme_color", "is_onboarding_done")


def _fill_unset_settings(target, source):
    if not target.name:
        target.name = source.name
    if target.gender == Gender.UNSET:
        target.gender = source.gender
    if target.theme_color == ThemeColor.WHITE:
        target.theme_color = source.theme_color
    target.is_onboarding_done = target.is_onboarding_done or source.is_onboarding_done
    if target.last_fridge_id is None:
        target.last_fridge_id = source.last_fridge_id


def _read_carried_contacts(target, source):
    """Return the user fields that ``target`` takes over from ``source``."""
    carried = {}
    # An email that was never confirmed proves nothing, so it stays behind.
    if target.email is None and source.email and source.is_email_verified:
        carried["email"] = source.email
        carried["is_email_verified"] = True
        if not target.has_usable_password() and source.has_usable_password():
            carried["password"] = source.password
    if target.phone is None and source.phone:
        carried["phone"] = source.phone
    if target.telegram_id is None and source.telegram_id is not None:
        carried["telegram_id"] = source.telegram_id
    return carried


def _has_only_defaults(row):
    for field in row._meta.concrete_fields:
        if field.primary_key or field.is_relation:
            continue
        if getattr(row, field.attname) != field.get_default():
            return False
    return True
