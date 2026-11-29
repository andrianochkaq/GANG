from threading import Barrier, Thread

import pytest
from django.db import connection

from apps.accounts.models import User
from apps.fridges.models import FridgeInvite, FridgeMembership
from apps.fridges.services import (
    InviteLimitReachedError,
    create_fridge,
    create_invite,
    redeem_invite,
)

pytestmark = pytest.mark.django_db(transaction=True)


def test_two_people_joining_at_once_on_the_last_place_only_one_succeeds():
    owner = User.objects.create_user("anna", email="anna@example.com")
    fridge = create_fridge(owner, "Дача")
    invite = create_invite(fridge, owner, max_uses=1)
    guests = [
        User.objects.create_user(nickname, email=f"{nickname}@example.com")
        for nickname in ("olga", "petro")
    ]
    start_together = Barrier(len(guests))
    outcomes = []

    def join(guest):
        try:
            start_together.wait()
            redeem_invite(invite.token, guest)
            outcomes.append("joined")
        except InviteLimitReachedError:
            outcomes.append("refused")
        finally:
            connection.close()

    threads = [Thread(target=join, args=(guest,)) for guest in guests]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    invite.refresh_from_db()
    assert sorted(outcomes) == ["joined", "refused"]
    assert invite.use_count == 1
    assert FridgeMembership.objects.filter(invite=invite).count() == 1
    assert FridgeInvite.objects.filter(fridge=fridge).count() == 2
