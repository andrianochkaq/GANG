from datetime import timedelta
from unittest.mock import patch

import pytest
from django.utils import timezone

from apps.accounts.models import User
from apps.fridges.models import (
    Fridge,
    FridgeInvite,
    FridgeMembership,
    FridgeRole,
    MembershipStatus,
)
from apps.fridges.ownership import (
    NEW_OWNER_NOTICE_TITLE,
    delete_account,
    exit_fridge,
    find_next_owner,
)
from apps.fridges.services import create_fridge

pytestmark = pytest.mark.django_db


def make_user(nickname):
    return User.objects.create_user(nickname, email=f"{nickname}@example.com")


def add_member(fridge, user, status=MembershipStatus.ACTIVE, days_ago=0, invite=None):
    return FridgeMembership.objects.create(
        fridge=fridge,
        user=user,
        status=status,
        invite=invite,
        joined_at=timezone.now() - timedelta(days=days_ago),
    )


@pytest.fixture
def owner():
    return make_user("anna")


@pytest.fixture
def fridge(owner):
    return create_fridge(owner, "Дача")


def test_the_longest_standing_active_member_is_next(fridge, owner):
    newer = make_user("olga")
    older = make_user("petro")
    add_member(fridge, newer, days_ago=1)
    add_member(fridge, older, days_ago=5)

    assert find_next_owner(fridge, owner) == older


def test_a_pending_request_is_never_next(fridge, owner):
    add_member(fridge, make_user("olga"), status=MembershipStatus.PENDING, days_ago=9)
    active = make_user("petro")
    add_member(fridge, active, days_ago=1)

    assert find_next_owner(fridge, owner) == active


def test_nobody_is_next_in_an_empty_fridge(fridge, owner):
    assert find_next_owner(fridge, owner) is None


def test_owner_exit_gives_the_roles_to_the_right_people(fridge, owner):
    guest = make_user("olga")
    add_member(fridge, guest, days_ago=2)

    result = exit_fridge(owner, fridge)

    fridge.refresh_from_db()
    assert result.new_owner == guest
    assert fridge.owner == guest
    guest_membership = FridgeMembership.objects.get(fridge=fridge, user=guest)
    assert guest_membership.role == FridgeRole.OWNER
    assert not FridgeMembership.objects.filter(fridge=fridge, user=owner).exists()


def test_owner_exit_deletes_a_fridge_nobody_can_take(fridge, owner):
    add_member(fridge, make_user("olga"), status=MembershipStatus.PENDING)

    result = exit_fridge(owner, fridge)

    assert result.was_fridge_deleted
    assert not Fridge.objects.filter(pk=fridge.pk).exists()


def test_a_member_exit_keeps_the_owner(fridge, owner):
    guest = make_user("olga")
    add_member(fridge, guest)

    result = exit_fridge(guest, fridge)

    fridge.refresh_from_db()
    assert fridge.owner == owner
    assert result.new_owner is None
    assert not result.was_fridge_deleted


def test_the_current_fridge_of_a_leaver_is_cleared(fridge, owner):
    guest = make_user("olga")
    add_member(fridge, guest)
    guest.last_fridge = fridge
    guest.save(update_fields=["last_fridge"])

    exit_fridge(guest, fridge)

    guest.refresh_from_db()
    assert guest.last_fridge is None


def test_the_links_of_a_leaver_are_revoked(fridge, owner):
    guest = make_user("olga")
    add_member(fridge, guest)
    invite = FridgeInvite.objects.create(fridge=fridge, created_by=guest)

    exit_fridge(guest, fridge)

    invite.refresh_from_db()
    assert invite.revoked_at is not None


def test_a_waiting_request_passes_to_the_owner(fridge, owner):
    guest = make_user("olga")
    add_member(fridge, guest)
    invite = FridgeInvite.objects.create(fridge=fridge, created_by=guest)
    asker = make_user("petro")
    add_member(fridge, asker, status=MembershipStatus.PENDING, invite=invite)

    exit_fridge(guest, fridge)

    invite.refresh_from_db()
    assert invite.created_by == owner
    assert FridgeMembership.objects.filter(
        fridge=fridge, user=asker, status=MembershipStatus.PENDING
    ).exists()


def test_the_link_of_an_owner_passes_to_the_new_owner(fridge, owner):
    guest = make_user("olga")
    add_member(fridge, guest)
    invite = FridgeInvite.objects.create(fridge=fridge, created_by=owner)
    add_member(
        fridge, make_user("petro"), status=MembershipStatus.PENDING, invite=invite
    )

    exit_fridge(owner, fridge)

    invite.refresh_from_db()
    assert invite.created_by == guest
    assert invite.revoked_at is not None


def test_the_new_owner_is_notified_after_commit(
    fridge, owner, django_capture_on_commit_callbacks
):
    guest = make_user("olga")
    add_member(fridge, guest)

    with patch("apps.fridges.ownership.send_notification") as send_notification:
        with django_capture_on_commit_callbacks(execute=True):
            exit_fridge(owner, fridge)

    send_notification.delay.assert_called_once()
    assert send_notification.delay.call_args.args[:2] == (
        guest.pk,
        NEW_OWNER_NOTICE_TITLE,
    )


def test_a_member_exit_notifies_nobody(
    fridge, owner, django_capture_on_commit_callbacks
):
    guest = make_user("olga")
    add_member(fridge, guest)

    with patch("apps.fridges.ownership.send_notification") as send_notification:
        with django_capture_on_commit_callbacks(execute=True):
            exit_fridge(guest, fridge)

    send_notification.delay.assert_not_called()


def test_a_broken_queue_does_not_undo_the_hand_over(
    fridge, owner, django_capture_on_commit_callbacks
):
    guest = make_user("olga")
    add_member(fridge, guest)

    with patch("apps.fridges.ownership.send_notification") as send_notification:
        send_notification.delay.side_effect = ConnectionError("down")
        with django_capture_on_commit_callbacks(execute=True):
            exit_fridge(owner, fridge)

    fridge.refresh_from_db()
    assert fridge.owner == guest


def test_deleting_an_account_hands_over_the_fridges_it_owned(fridge, owner):
    guest = make_user("olga")
    add_member(fridge, guest)

    delete_account(owner)

    assert not User.objects.filter(pk=owner.pk).exists()
    fridge.refresh_from_db()
    assert fridge.owner == guest


def test_deleting_an_account_removes_it_from_fridges_it_joined(fridge, owner):
    guest = make_user("olga")
    add_member(fridge, guest)

    delete_account(guest)

    assert Fridge.objects.filter(pk=fridge.pk, owner=owner).exists()
    assert not FridgeMembership.objects.filter(fridge=fridge, user_id=guest.pk).exists()


def test_deleting_an_account_removes_fridges_nobody_can_take(fridge, owner):
    delete_account(owner)

    assert not Fridge.objects.filter(pk=fridge.pk).exists()
