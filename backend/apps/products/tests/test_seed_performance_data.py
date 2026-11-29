import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from apps.accounts.models import User
from apps.fridges.models import Fridge, FridgeMembership, MembershipStatus
from apps.products.models import FridgeItem, StockMovement

pytestmark = pytest.mark.django_db


@pytest.fixture
def debug_on(settings):
    settings.DEBUG = True


def test_seed_makes_users_fridges_items_and_history(debug_on):
    call_command("seed_performance_data", users=3, items=4)

    assert User.objects.filter(nickname__startswith="loadtest").count() == 3
    assert Fridge.objects.count() == 3
    assert FridgeItem.objects.count() == 12
    assert StockMovement.objects.count() == 12
    assert FridgeMembership.objects.filter(status=MembershipStatus.ACTIVE).count() == 3


def test_seed_makes_every_user_the_owner_of_their_fridge(debug_on):
    call_command("seed_performance_data", users=2, items=1)

    for fridge in Fridge.objects.select_related("owner"):
        assert fridge.memberships.get().user == fridge.owner
        assert fridge.items.get().added_by == fridge.owner


def test_seed_works_in_several_batches(debug_on):
    call_command("seed_performance_data", users=51, items=1)

    assert Fridge.objects.count() == 51


def test_seed_refuses_to_run_without_debug(settings):
    settings.DEBUG = False

    with pytest.raises(CommandError, match="DEBUG"):
        call_command("seed_performance_data", users=1, items=1)

    assert User.objects.count() == 0


def test_seed_refuses_to_run_twice(debug_on):
    call_command("seed_performance_data", users=1, items=1)

    with pytest.raises(CommandError, match="already"):
        call_command("seed_performance_data", users=1, items=1)

    assert User.objects.count() == 1


def test_seed_refuses_an_empty_request(debug_on):
    with pytest.raises(CommandError, match="at least 1"):
        call_command("seed_performance_data", users=0, items=1)
