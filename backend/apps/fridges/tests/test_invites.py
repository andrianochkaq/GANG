from datetime import timedelta

import pytest
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.fridges.models import (
    Fridge,
    FridgeInvite,
    FridgeMembership,
    MembershipStatus,
)
from apps.fridges.services import (
    INVITE_TTL_DAYS,
    InviteExpiredError,
    InviteLimitReachedError,
    InviteNotAllowedError,
    InviteNotFoundError,
    InviteRevokedError,
    InviteUnusableError,
    create_fridge,
    create_invite,
    redeem_invite,
    revoke_invite,
)

pytestmark = pytest.mark.django_db


def make_user(nickname):
    return User.objects.create_user(nickname, email=f"{nickname}@example.com")


def add_member(fridge, user, status=MembershipStatus.ACTIVE):
    return FridgeMembership.objects.create(fridge=fridge, user=user, status=status)


@pytest.fixture
def owner():
    return make_user("anna")


@pytest.fixture
def fridge(owner):
    return create_fridge(owner, "Дача")


# --- creating a link ---


def test_new_invite_has_a_token_a_zero_counter_and_a_week_to_live(fridge, owner):
    before = timezone.now()

    invite = create_invite(fridge, owner, max_uses=3)

    assert len(invite.token) >= 32
    assert invite.created_by == owner
    assert invite.max_uses == 3
    assert invite.use_count == 0
    assert invite.revoked_at is None
    expected = before + timedelta(days=INVITE_TTL_DAYS)
    assert abs(invite.expires_at - expected) < timedelta(minutes=1)


def test_every_invite_gets_its_own_token(fridge, owner):
    first = create_invite(fridge, owner, max_uses=1)
    second = create_invite(fridge, owner, max_uses=1)

    assert first.token != second.token


def test_invite_can_be_made_without_an_expiry(fridge, owner):
    invite = create_invite(fridge, owner, max_uses=1, expires_in_days=None)

    assert invite.expires_at is None
    assert invite.is_valid


def test_any_active_member_can_create_an_invite(fridge):
    member = make_user("olga")
    add_member(fridge, member)

    invite = create_invite(fridge, member, max_uses=2)

    assert invite.created_by == member
    assert invite.fridge == fridge


def test_pending_member_cannot_create_an_invite(fridge):
    pending = make_user("petro")
    add_member(fridge, pending, status=MembershipStatus.PENDING)

    with pytest.raises(InviteNotAllowedError):
        create_invite(fridge, pending, max_uses=2)


def test_outsider_cannot_create_an_invite(fridge):
    with pytest.raises(InviteNotAllowedError):
        create_invite(fridge, make_user("ivan"), max_uses=2)


def test_invite_needs_at_least_one_use(fridge, owner):
    with pytest.raises(ValueError):
        create_invite(fridge, owner, max_uses=0)


def test_database_refuses_a_counter_above_the_limit(fridge, owner):
    invite = create_invite(fridge, owner, max_uses=1)

    with pytest.raises(IntegrityError), transaction.atomic():
        FridgeInvite.objects.filter(pk=invite.pk).update(use_count=2)


# --- joining with a link ---


def test_limit_of_two_lets_two_people_join_and_refuses_the_third(fridge, owner):
    invite = create_invite(fridge, owner, max_uses=2)
    first, second, third = make_user("olga"), make_user("petro"), make_user("ivan")

    redeem_invite(invite.token, first)
    redeem_invite(invite.token, second)
    with pytest.raises(InviteLimitReachedError):
        redeem_invite(invite.token, third)

    invite.refresh_from_db()
    assert invite.use_count == 2
    assert not invite.is_valid
    assert not FridgeMembership.objects.filter(fridge=fridge, user=third).exists()


def test_joining_makes_the_user_an_active_member(fridge, owner):
    invite = create_invite(fridge, owner, max_uses=1)
    guest = make_user("olga")

    membership = redeem_invite(invite.token, guest)

    assert membership.fridge == fridge
    assert membership.status == MembershipStatus.ACTIVE
    assert Fridge.objects.visible_to(guest).filter(pk=fridge.pk).exists()


def test_each_link_keeps_its_own_counter(fridge, owner):
    small = create_invite(fridge, owner, max_uses=1)
    large = create_invite(fridge, owner, max_uses=5)

    redeem_invite(small.token, make_user("olga"))

    small.refresh_from_db()
    large.refresh_from_db()
    assert small.use_count == 1
    assert large.use_count == 0
    assert large.is_valid


def test_revoked_link_is_refused(fridge, owner):
    invite = create_invite(fridge, owner, max_uses=2)
    revoke_invite(invite)

    with pytest.raises(InviteRevokedError):
        redeem_invite(invite.token, make_user("olga"))

    invite.refresh_from_db()
    assert invite.use_count == 0


def test_expired_link_is_refused(fridge, owner):
    invite = create_invite(fridge, owner, max_uses=2)
    FridgeInvite.objects.filter(pk=invite.pk).update(
        expires_at=timezone.now() - timedelta(minutes=1)
    )

    with pytest.raises(InviteExpiredError):
        redeem_invite(invite.token, make_user("olga"))


def test_unknown_token_is_refused(fridge):
    with pytest.raises(InviteNotFoundError):
        redeem_invite("no-such-token", make_user("olga"))


def test_every_refusal_is_an_unusable_invite_error(fridge, owner):
    invite = create_invite(fridge, owner, max_uses=1)
    revoke_invite(invite)

    with pytest.raises(InviteUnusableError):
        redeem_invite(invite.token, make_user("olga"))


def test_active_member_does_not_use_a_place_of_the_link(fridge, owner):
    invite = create_invite(fridge, owner, max_uses=1)

    redeem_invite(invite.token, owner)

    invite.refresh_from_db()
    assert invite.use_count == 0


def test_pending_member_becomes_active_and_uses_a_place(fridge, owner):
    pending = make_user("petro")
    add_member(fridge, pending, status=MembershipStatus.PENDING)
    invite = create_invite(fridge, owner, max_uses=1)

    redeem_invite(invite.token, pending)

    membership = FridgeMembership.objects.get(fridge=fridge, user=pending)
    invite.refresh_from_db()
    assert membership.status == MembershipStatus.ACTIVE
    assert invite.use_count == 1


# --- revoking a link ---


def test_revoking_twice_keeps_the_first_time(fridge, owner):
    invite = create_invite(fridge, owner, max_uses=1)

    revoke_invite(invite)
    first_time = invite.revoked_at
    revoke_invite(invite)

    assert invite.is_revoked
    assert invite.revoked_at == first_time
