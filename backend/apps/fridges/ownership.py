"""Who owns a fridge when its owner goes away, and what a leaver leaves behind.

A fridge always has an owner who is an active member. When the owner
leaves, deletes the fridge or deletes their account, the fridge goes to the
active member who joined earliest (``joined_at``, the moment they joined or
asked to join; the oldest id breaks a tie). The fridge is deleted only when
no other active member is left: people who only asked to join do not keep
it alive, and their requests go with it.

Whoever leaves a fridge, owner or not, also leaves their invitation links
behind: the links are revoked, and the requests that are still waiting on
them pass to the owner, who can answer them (a request is answered by the
creator of its link, so the owner becomes the creator of such a link).

The new owner is told through the channels they turned on (``notifications``).

Use ``exit_fridge`` for one fridge. ``delete_account`` hands over every
fridge of a user and then deletes them. Deleting a user in any other way
would delete the fridges they own together with the members' food, so an
account is deleted only through ``delete_account``.
"""

import logging
from dataclasses import dataclass

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.notifications.tasks import send_notification

from .models import (
    Fridge,
    FridgeInvite,
    FridgeMembership,
    FridgeRole,
    MembershipStatus,
)

logger = logging.getLogger(__name__)

NEW_OWNER_NOTICE_TITLE = "Ви тепер власник холодильника"


@dataclass(frozen=True)
class FridgeExit:
    """What happened when somebody left a fridge.

    ``was_fridge_deleted`` is true when nobody was left to take it over;
    ``new_owner`` is the user who got it, when the leaver was the owner.
    """

    was_fridge_deleted: bool
    new_owner: object = None


def find_next_owner(fridge, leaving_user):
    """The active member, other than ``leaving_user``, who joined earliest."""
    membership = (
        FridgeMembership.objects.filter(fridge=fridge, status=MembershipStatus.ACTIVE)
        .exclude(user=leaving_user)
        .select_related("user")
        .order_by("joined_at", "pk")
        .first()
    )
    return membership.user if membership is not None else None


@transaction.atomic
def exit_fridge(user, fridge):
    """Take ``user`` out of ``fridge``, whoever they are in it.

    An owner hands the fridge over first. If nobody can take it, it is
    deleted. Returns a ``FridgeExit``.
    """
    # The lock keeps a join, an approval or another exit from running
    # while the next owner is chosen.
    locked_fridge = Fridge.objects.select_for_update().get(pk=fridge.pk)
    new_owner = None
    if locked_fridge.owner_id == user.pk:
        new_owner = find_next_owner(locked_fridge, user)
        if new_owner is None:
            locked_fridge.delete()
            return FridgeExit(was_fridge_deleted=True)
        _hand_over(locked_fridge, new_owner)
    _release_invites(locked_fridge, user)
    FridgeMembership.objects.filter(fridge=locked_fridge, user=user).delete()
    if user.last_fridge_id == locked_fridge.pk:
        user.last_fridge = None
        user.save(update_fields=["last_fridge"])
    if new_owner is not None:
        _notify_new_owner(locked_fridge, new_owner)
    return FridgeExit(was_fridge_deleted=False, new_owner=new_owner)


@transaction.atomic
def hand_over_fridges(user):
    """Take ``user`` out of every fridge they are in or own.

    Fridges they owned go to the members who joined earliest; a fridge
    with nobody else active is deleted. Requests that only waited for the
    user to approve them pass to the owners.
    """
    fridges = Fridge.objects.filter(Q(owner=user) | Q(memberships__user=user))
    for fridge in fridges.distinct().order_by("created_at", "pk"):
        exit_fridge(user, fridge)


@transaction.atomic
def delete_account(user):
    """Delete the user's account; their fridges stay for the other members."""
    hand_over_fridges(user)
    user.delete()


def _hand_over(fridge, new_owner):
    old_owner_id = fridge.owner_id
    fridge.owner = new_owner
    fridge.save(update_fields=["owner"])
    FridgeMembership.objects.filter(fridge=fridge, user=new_owner).update(
        role=FridgeRole.OWNER
    )
    FridgeMembership.objects.filter(fridge=fridge, user_id=old_owner_id).update(
        role=FridgeRole.MEMBER
    )


def _release_invites(fridge, user):
    """Revoke the links of ``user``; the owner takes over their waiting requests."""
    invites = FridgeInvite.objects.filter(fridge=fridge, created_by=user)
    invites.filter(revoked_at__isnull=True).update(revoked_at=timezone.now())
    waiting_invite_ids = FridgeMembership.objects.filter(
        invite__in=invites,
        status=MembershipStatus.PENDING,
    ).values("invite_id")
    invites.filter(pk__in=waiting_invite_ids).update(created_by=fridge.owner)


def _notify_new_owner(fridge, new_owner):
    """Tell the new owner, once the hand-over is saved."""
    body = f"Попередній власник залишив «{fridge.name}». Тепер він належить вам."
    new_owner_id = new_owner.pk

    def send_notice():
        try:
            send_notification.delay(new_owner_id, NEW_OWNER_NOTICE_TITLE, body)
        except Exception as error:
            # The hand-over is saved; a broken queue must not undo it.
            logger.warning(
                "A new-owner notice was not queued: %s", type(error).__name__
            )

    transaction.on_commit(send_notice)
