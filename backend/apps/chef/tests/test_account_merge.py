import pytest

from apps.accounts.models import User
from apps.accounts.services.merge import merge_accounts
from apps.chef.models import ChefConversation
from apps.fridges.models import Fridge

pytestmark = pytest.mark.django_db


def test_the_chats_of_the_source_go_to_the_target():
    target = User.objects.create_user("target", phone="+380501234567")
    source = User.objects.create_user("source", telegram_id=123456789)
    conversation = ChefConversation.objects.create(
        user=source,
        fridge=Fridge.objects.get(owner=source),
    )

    merge_accounts(target, source)

    conversation.refresh_from_db()
    assert conversation.user == target
