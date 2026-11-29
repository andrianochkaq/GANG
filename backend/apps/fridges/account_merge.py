"""Moves the fridges of a merged account to the account that stays."""

from .models import Fridge, FridgeMembership, FridgeRole, MembershipStatus


def merge_fridge_data(target, source):
    """Give ``target`` the fridges and the memberships of ``source``.

    A fridge that both accounts belong to keeps one membership: it is
    active if either was, and owner if either was.
    """
    Fridge.objects.filter(owner=source).update(owner=target)
    for membership in FridgeMembership.objects.filter(user=source):
        kept = FridgeMembership.objects.filter(
            fridge_id=membership.fridge_id,
            user=target,
        ).first()
        if kept is None:
            membership.user = target
            membership.save(update_fields=["user"])
            continue
        if membership.status == MembershipStatus.ACTIVE:
            kept.status = MembershipStatus.ACTIVE
        if membership.role == FridgeRole.OWNER:
            kept.role = FridgeRole.OWNER
        kept.save(update_fields=["status", "role"])
        membership.delete()
