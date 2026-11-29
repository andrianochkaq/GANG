"""Fridge rules that more than one place needs."""

import logging
from datetime import timedelta

from django.db import transaction
from django.db.models import Count, F, IntegerField, OuterRef, Q, Subquery
from django.db.models.functions import Coalesce
from django.utils import timezone

from apps.notifications.tasks import send_notification
from apps.products.models import FridgeItem

from .models import (
    Fridge,
    FridgeInvite,
    FridgeMembership,
    FridgeRole,
    MembershipStatus,
)

logger = logging.getLogger(__name__)

DEFAULT_FRIDGE_NAME = "Мій холодильник"
INVITE_TTL_DAYS = 7
JOIN_REQUEST_NOTICE_TITLE = "Новий запит у холодильник"


@transaction.atomic
def create_fridge(owner, name):
    """Create a fridge and make its owner an active member with role owner."""
    fridge = Fridge.objects.create(name=name, owner=owner)
    FridgeMembership.objects.create(
        fridge=fridge,
        user=owner,
        role=FridgeRole.OWNER,
        status=MembershipStatus.ACTIVE,
    )
    return fridge


@transaction.atomic
def create_default_fridge(user):
    """Give the user their first fridge; do nothing if they already own one."""
    existing_fridge = Fridge.objects.filter(owner=user).first()
    if existing_fridge is not None:
        return existing_fridge
    return create_fridge(user, DEFAULT_FRIDGE_NAME)


class FridgeHasMembersError(Exception):
    """The fridge cannot be deleted: other people still use it."""


class OwnerCannotLeaveError(Exception):
    """The owner cannot leave. Handing the fridge over is FC-708."""


def annotate_fridge_summary(fridges):
    """Add ``member_count`` and ``product_count`` to a queryset of fridges.

    The members and the items are counted in subqueries, because a filter on
    the same relation (``visible_to``) would otherwise leave only the
    caller's row.
    """
    active_members = (
        FridgeMembership.objects.filter(
            fridge=OuterRef("pk"),
            status=MembershipStatus.ACTIVE,
        )
        .order_by()
        .values("fridge")
        .annotate(total=Count("pk"))
        .values("total")
    )
    items = (
        FridgeItem.objects.filter(fridge=OuterRef("pk"))
        .order_by()
        .values("fridge")
        .annotate(total=Count("pk"))
        .values("total")
    )
    return fridges.annotate(
        member_count=Coalesce(
            Subquery(active_members),
            0,
            output_field=IntegerField(),
        ),
        product_count=Coalesce(
            Subquery(items),
            0,
            output_field=IntegerField(),
        ),
    )


def find_current_fridge_id(user):
    """Return the id of the fridge the user is working in, or ``None``.

    It is the fridge picked last if the user is still a member of it;
    otherwise the oldest fridge of the user.
    """
    visible_fridges = Fridge.objects.visible_to(user)
    if user.last_fridge_id is not None:
        if visible_fridges.filter(pk=user.last_fridge_id).exists():
            return user.last_fridge_id
    return (
        visible_fridges.order_by("created_at", "pk")
        .values_list("pk", flat=True)
        .first()
    )


def select_fridge(user, fridge):
    """Remember the fridge as the one the user works in."""
    user.last_fridge = fridge
    user.save(update_fields=["last_fridge"])


@transaction.atomic
def leave_fridge(user, fridge):
    """Remove the user from the fridge; the owner cannot leave it."""
    if fridge.owner_id == user.pk:
        raise OwnerCannotLeaveError
    FridgeMembership.objects.filter(fridge=fridge, user=user).delete()
    if user.last_fridge_id == fridge.pk:
        user.last_fridge = None
        user.save(update_fields=["last_fridge"])


@transaction.atomic
def delete_fridge(fridge):
    """Delete a fridge that has no members besides its owner."""
    # The lock keeps a member from being approved while the fridge is checked.
    locked_fridge = Fridge.objects.select_for_update().get(pk=fridge.pk)
    other_members = FridgeMembership.objects.filter(
        fridge=locked_fridge,
        status=MembershipStatus.ACTIVE,
    ).exclude(user=locked_fridge.owner)
    if other_members.exists():
        raise FridgeHasMembersError
    locked_fridge.delete()


class InviteNotAllowedError(Exception):
    """Only an active member of the fridge may create an invitation link."""


class InviteUnusableError(Exception):
    """The invitation link cannot be used to join the fridge."""


class InviteNotFoundError(InviteUnusableError):
    """No invitation link has this token."""


class InviteRevokedError(InviteUnusableError):
    """The invitation link was revoked."""


class InviteExpiredError(InviteUnusableError):
    """The invitation link has expired."""


class InviteLimitReachedError(InviteUnusableError):
    """The invitation link was already used as many times as it allows."""


def create_invite(fridge, created_by, max_uses, expires_in_days=INVITE_TTL_DAYS):
    """Create an invitation link; any active member of the fridge may do it.

    ``expires_in_days=None`` makes a link that never expires.
    """
    if max_uses < 1:
        raise ValueError("max_uses must be at least 1")
    is_active_member = FridgeMembership.objects.filter(
        fridge=fridge,
        user=created_by,
        status=MembershipStatus.ACTIVE,
    ).exists()
    if not is_active_member:
        raise InviteNotAllowedError
    expires_at = None
    if expires_in_days is not None:
        expires_at = timezone.now() + timedelta(days=expires_in_days)
    return FridgeInvite.objects.create(
        fridge=fridge,
        created_by=created_by,
        max_uses=max_uses,
        expires_at=expires_at,
    )


def revoke_invite(invite):
    """Revoke the link; revoking it again keeps the first time."""
    if invite.revoked_at is None:
        invite.revoked_at = timezone.now()
        invite.save(update_fields=["revoked_at"])
    return invite


class InviteRevokeNotAllowedError(Exception):
    """Only the creator of a link or the owner of the fridge may revoke it."""


class InviteNotInFridgeError(Exception):
    """The fridge has no such invitation link."""


class JoinRequestNotFoundError(Exception):
    """The fridge has no pending request with this id."""


class JoinRequestNotAllowedError(Exception):
    """Only the creator of the link may answer a request that came through it."""


class MemberNotFoundError(Exception):
    """The fridge has no active member with this id."""


class OwnerCannotBeRemovedError(Exception):
    """The owner stays in the fridge; they can only delete it."""


def list_invites(fridge, user):
    """Return the working links the user may see.

    The owner sees the links of everybody, any other member only their own.
    Revoked, expired and used-up links are left out.
    """
    invites = FridgeInvite.objects.filter(
        fridge=fridge,
        revoked_at__isnull=True,
        use_count__lt=F("max_uses"),
    ).filter(Q(expires_at__isnull=True) | Q(expires_at__gt=timezone.now()))
    if fridge.owner_id != user.pk:
        invites = invites.filter(created_by=user)
    return invites.select_related("created_by").order_by("created_at", "pk")


def find_invite(fridge, invite_id):
    """Return the link of the fridge with this id."""
    invite = FridgeInvite.objects.filter(fridge=fridge, pk=invite_id).first()
    if invite is None:
        raise InviteNotInFridgeError
    return invite


def revoke_invite_as(invite, user):
    """Revoke the link for the user: its creator or the fridge owner."""
    is_owner = invite.fridge.owner_id == user.pk
    if invite.created_by_id != user.pk and not is_owner:
        raise InviteRevokeNotAllowedError
    return revoke_invite(invite)


def _find_invite_by_token(token, lock=False):
    invites = FridgeInvite.objects.all()
    if lock:
        invites = invites.select_for_update()
    try:
        return invites.get(token=token)
    except FridgeInvite.DoesNotExist:
        raise InviteNotFoundError from None


def _check_invite_is_usable(invite):
    if invite.is_revoked:
        raise InviteRevokedError
    if invite.is_expired:
        raise InviteExpiredError
    if not invite.has_uses_left:
        raise InviteLimitReachedError


def preview_invite(token, user):
    """Return the link and the user's membership in its fridge (or ``None``).

    A link that cannot be used raises an ``InviteUnusableError``, unless the
    user already belongs to the fridge.
    """
    invite = _find_invite_by_token(token)
    membership = FridgeMembership.objects.filter(
        fridge_id=invite.fridge_id,
        user=user,
    ).first()
    if membership is None:
        _check_invite_is_usable(invite)
    return invite, membership


@transaction.atomic
def redeem_invite(token, user):
    """Ask to join the fridge the link leads to; the creator must approve.

    The request is a pending membership tied to the link and uses one place
    of it. Someone who already belongs to the fridge, active or waiting,
    gets their membership back and does not use a place. When the last
    place is taken, the creator gets a fresh link with the same limit.
    """
    # The lock keeps two joins from taking the last place of a link.
    invite = _find_invite_by_token(token, lock=True)
    membership = FridgeMembership.objects.filter(
        fridge_id=invite.fridge_id,
        user=user,
    ).first()
    if membership is not None:
        return membership
    _check_invite_is_usable(invite)
    membership = FridgeMembership.objects.create(
        fridge_id=invite.fridge_id,
        user=user,
        status=MembershipStatus.PENDING,
        invite=invite,
    )
    invite.use_count += 1
    invite.save(update_fields=["use_count"])
    if not invite.has_uses_left:
        _create_replacement_invite(invite)
    _notify_join_request(invite, user)
    return membership


def _create_replacement_invite(invite):
    """Give the creator a new link with the limit of the used-up one."""
    is_creator_active = FridgeMembership.objects.filter(
        fridge_id=invite.fridge_id,
        user_id=invite.created_by_id,
        status=MembershipStatus.ACTIVE,
    ).exists()
    if not is_creator_active:
        return None
    expires_at = None
    if invite.expires_at is not None:
        expires_at = timezone.now() + timedelta(days=INVITE_TTL_DAYS)
    return FridgeInvite.objects.create(
        fridge_id=invite.fridge_id,
        created_by_id=invite.created_by_id,
        max_uses=invite.max_uses,
        expires_at=expires_at,
    )


def _notify_join_request(invite, guest):
    """Tell the creator of the link about the request, once it is saved."""
    creator_id = invite.created_by_id
    guest_name = guest.name or guest.nickname
    body = f"{guest_name} хоче долучитися до «{invite.fridge.name}»."

    def send_notice():
        try:
            send_notification.delay(creator_id, JOIN_REQUEST_NOTICE_TITLE, body)
        except Exception as error:
            # The request is saved; a broken queue must not fail the join.
            logger.warning("A join notice was not queued: %s", type(error).__name__)

    transaction.on_commit(send_notice)


def list_members(fridge, user):
    """Return the active members and the requests that came through the
    links of the user."""
    return (
        FridgeMembership.objects.filter(fridge=fridge)
        .filter(
            Q(status=MembershipStatus.ACTIVE)
            | Q(status=MembershipStatus.PENDING, invite__created_by=user)
        )
        .select_related("user")
        .order_by("joined_at", "pk")
    )


def _find_join_request(fridge, membership_id, approver):
    """Return the pending request if the approver created its link."""
    membership = FridgeMembership.objects.filter(
        fridge=fridge,
        pk=membership_id,
        status=MembershipStatus.PENDING,
    ).first()
    if membership is None:
        raise JoinRequestNotFoundError
    is_creator = FridgeInvite.objects.filter(
        pk=membership.invite_id,
        created_by=approver,
    ).exists()
    if not is_creator:
        raise JoinRequestNotAllowedError
    return membership


@transaction.atomic
def approve_join_request(fridge, membership_id, approver):
    """Let the person in; only the creator of the request's link may."""
    _find_join_request(fridge, membership_id, approver)
    membership = (
        FridgeMembership.objects.select_for_update()
        .filter(pk=membership_id, status=MembershipStatus.PENDING)
        .first()
    )
    if membership is None:
        raise JoinRequestNotFoundError
    membership.status = MembershipStatus.ACTIVE
    membership.save(update_fields=["status"])
    return membership


@transaction.atomic
def reject_join_request(fridge, membership_id, approver):
    """Turn the request down and give its place back to the link."""
    membership = _find_join_request(fridge, membership_id, approver)
    # Same order as ``redeem_invite``: the link first, then the request.
    invite = FridgeInvite.objects.select_for_update().get(pk=membership.invite_id)
    request = (
        FridgeMembership.objects.select_for_update()
        .filter(pk=membership_id, status=MembershipStatus.PENDING)
        .first()
    )
    if request is None:
        raise JoinRequestNotFoundError
    request.delete()
    invite.use_count = max(invite.use_count - 1, 0)
    invite.save(update_fields=["use_count"])


@transaction.atomic
def remove_member(fridge, membership_id):
    """Take an active member out of the fridge; the owner stays."""
    membership = (
        FridgeMembership.objects.filter(
            fridge=fridge,
            pk=membership_id,
            status=MembershipStatus.ACTIVE,
        )
        .select_related("user")
        .first()
    )
    if membership is None:
        raise MemberNotFoundError
    if membership.user_id == fridge.owner_id:
        raise OwnerCannotBeRemovedError
    leave_fridge(membership.user, fridge)
