import pytest

from apps.accounts.models import User
from apps.accounts.services.merge import merge_accounts
from apps.nutrition.models import WaterLog

pytestmark = pytest.mark.django_db


def test_the_water_log_of_the_source_goes_to_the_target():
    target = User.objects.create_user("target", phone="+380501234567")
    source = User.objects.create_user("source", telegram_id=123456789)
    WaterLog.objects.create(user=target, amount_ml=200)
    WaterLog.objects.create(user=source, amount_ml=300)

    merge_accounts(target, source)

    amounts = WaterLog.objects.filter(user=target).values_list("amount_ml", flat=True)
    assert sorted(amounts) == [200, 300]
