import pytest

from apps.accounts.models import User
from apps.accounts.services.merge import merge_accounts
from apps.fridges.models import (
    Fridge,
    FridgeMembership,
    FridgeRole,
    MembershipStatus,
)
from apps.fridges.services import create_fridge

pytestmark = pytest.mark.django_db


@pytest.fixture
def target():
    return User.objects.create_user("target", phone="+380501234567")


@pytest.fixture
def source():
    return User.objects.create_user("source", telegram_id=123456789)


@pytest.fixture
def shared_fridge():
    host = User.objects.create_user("host", email="host@example.com")
    return create_fridge(host, "Спільний")


def join(fridge, user, status, role=FridgeRole.MEMBER):
    return FridgeMembership.objects.create(
        fridge=fridge,
        user=user,
        role=role,
        status=status,
    )


def test_the_target_sees_the_fridges_of_both_accounts(target, source):
    source_fridge = create_fridge(source, "Дача")

    merge_accounts(target, source)

    visible = Fridge.objects.visible_to(target)
    assert "Дача" in set(visible.values_list("name", flat=True))
    assert Fridge.objects.get(pk=source_fridge.pk).owner == target
    # The default fridge of each account and the one that was added.
    assert visible.count() == 3


def test_a_fridge_shared_with_both_accounts_keeps_one_membership(
    target, source, shared_fridge
):
    join(shared_fridge, target, MembershipStatus.ACTIVE)
    join(shared_fridge, source, MembershipStatus.ACTIVE)

    merge_accounts(target, source)

    assert FridgeMembership.objects.filter(fridge=shared_fridge).count() == 2
    assert FridgeMembership.objects.filter(fridge=shared_fridge, user=target).exists()


def test_a_pending_request_becomes_active_if_the_source_was_active(
    target, source, shared_fridge
):
    join(shared_fridge, target, MembershipStatus.PENDING)
    join(shared_fridge, source, MembershipStatus.ACTIVE)

    merge_accounts(target, source)

    kept = FridgeMembership.objects.get(fridge=shared_fridge, user=target)
    assert kept.status == MembershipStatus.ACTIVE


def test_the_owner_role_of_the_source_is_kept(target, source):
    own_fridge = Fridge.objects.get(owner=source)
    join(own_fridge, target, MembershipStatus.ACTIVE)

    merge_accounts(target, source)

    kept = FridgeMembership.objects.get(fridge=own_fridge, user=target)
    assert kept.role == FridgeRole.OWNER
    assert Fridge.objects.get(pk=own_fridge.pk).owner == target
