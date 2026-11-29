import pytest

from apps.accounts.models import User
from apps.accounts.services.merge import merge_accounts
from apps.fridges.models import Fridge
from apps.receipts.models import Receipt

pytestmark = pytest.mark.django_db


def test_the_receipts_of_the_source_are_credited_to_the_target():
    target = User.objects.create_user("target", phone="+380501234567")
    source = User.objects.create_user("source", telegram_id=123456789)
    receipt = Receipt.objects.create(
        fridge=Fridge.objects.get(owner=source),
        uploaded_by=source,
        image="receipts/test.jpg",
        content_type="image/jpeg",
        size_bytes=1,
    )

    merge_accounts(target, source)

    receipt.refresh_from_db()
    assert receipt.uploaded_by == target
