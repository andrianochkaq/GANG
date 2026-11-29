import uuid
from datetime import timedelta
from unittest.mock import patch

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.fridges.models import (
    FridgeInvite,
    FridgeMembership,
    MembershipStatus,
)
from apps.fridges.services import create_fridge, create_invite, redeem_invite

pytestmark = pytest.mark.django_db


def make_user(nickname):
    return User.objects.create_user(nickname, email=f"{nickname}@example.com")


def add_member(fridge, user, status=MembershipStatus.ACTIVE):
    return FridgeMembership.objects.create(fridge=fridge, user=user, status=status)


def client_for(user):
    api_client = APIClient()
    api_client.force_authenticate(user=user)
    return api_client


def invites_url(fridge):
    return f"/api/fridges/{fridge.pk}/invites/"


def invite_url(fridge, invite):
    return f"{invites_url(fridge)}{invite.pk}/"


def members_url(fridge):
    return f"/api/fridges/{fridge.pk}/members/"


def member_url(fridge, membership, action=""):
    return f"{members_url(fridge)}{membership.pk}/{action}"


def info_url(invite):
    return f"/api/invites/{invite.token}/"


def join_url(invite):
    return f"/api/invites/{invite.token}/join/"


@pytest.fixture(autouse=True)
def queue():
    with patch("apps.fridges.services.send_notification") as mocked:
        yield mocked


@pytest.fixture
def owner():
    return make_user("anna")


@pytest.fixture
def fridge(owner):
    return create_fridge(owner, "Дача")


@pytest.fixture
def member(fridge):
    member = make_user("olga")
    add_member(fridge, member)
    return member


# --- creating and listing links ---


def test_member_creates_a_link(fridge, member):
    response = client_for(member).post(invites_url(fridge), {"max_uses": 3})

    assert response.status_code == 201
    body = response.json()
    assert body["max_uses"] == 3
    assert body["use_count"] == 0
    assert body["created_by"] == str(member.pk)
    assert body["url"].endswith(f"/join/{body['token']}")
    assert FridgeInvite.objects.get(pk=body["id"]).created_by == member


@pytest.mark.parametrize("max_uses", [0, -1, 101, "many", None])
def test_link_with_a_bad_limit_is_refused(fridge, owner, max_uses):
    url = invites_url(fridge)
    response = client_for(owner).post(url, {"max_uses": max_uses}, format="json")

    assert response.status_code == 400
    assert response.json()["code"] == "validation_error"
    assert "max_uses" in response.json()["fields"]


def test_outsider_and_pending_member_get_404_on_links(fridge):
    outsider = make_user("ivan")
    pending = make_user("petro")
    add_member(fridge, pending, status=MembershipStatus.PENDING)

    for user in (outsider, pending):
        assert client_for(user).get(invites_url(fridge)).status_code == 404
        response = client_for(user).post(invites_url(fridge), {"max_uses": 1})
        assert response.status_code == 404


def test_links_need_a_login(fridge):
    assert APIClient().get(invites_url(fridge)).status_code == 401


def test_member_lists_only_own_links_and_owner_lists_all(fridge, owner, member):
    own = create_invite(fridge, member, max_uses=1)
    others = create_invite(fridge, owner, max_uses=1)

    member_items = client_for(member).get(invites_url(fridge)).json()
    owner_items = client_for(owner).get(invites_url(fridge)).json()
    member_ids = [item["id"] for item in member_items]
    owner_ids = [item["id"] for item in owner_items]

    assert member_ids == [str(own.pk)]
    assert sorted(owner_ids) == sorted([str(own.pk), str(others.pk)])


def test_list_leaves_out_revoked_expired_and_used_up_links(fridge, owner):
    working = create_invite(fridge, owner, max_uses=2)
    revoked = create_invite(fridge, owner, max_uses=2)
    client_for(owner).delete(invite_url(fridge, revoked))
    expired = create_invite(fridge, owner, max_uses=2)
    FridgeInvite.objects.filter(pk=expired.pk).update(
        expires_at=timezone.now() - timedelta(minutes=1)
    )
    used_up = create_invite(fridge, owner, max_uses=1)
    FridgeInvite.objects.filter(pk=used_up.pk).update(use_count=1)

    ids = [item["id"] for item in client_for(owner).get(invites_url(fridge)).json()]

    assert ids == [str(working.pk)]


# --- revoking a link ---


def test_creator_revokes_own_link(fridge, member):
    invite = create_invite(fridge, member, max_uses=1)

    response = client_for(member).delete(invite_url(fridge, invite))

    invite.refresh_from_db()
    assert response.status_code == 204
    assert invite.is_revoked


def test_owner_revokes_a_link_of_a_member(fridge, owner, member):
    invite = create_invite(fridge, member, max_uses=1)

    response = client_for(owner).delete(invite_url(fridge, invite))

    invite.refresh_from_db()
    assert response.status_code == 204
    assert invite.is_revoked


def test_member_cannot_revoke_a_link_of_somebody_else(fridge, owner, member):
    invite = create_invite(fridge, owner, max_uses=1)

    response = client_for(member).delete(invite_url(fridge, invite))

    invite.refresh_from_db()
    assert response.status_code == 403
    assert response.json()["code"] == "invite_creator_only"
    assert not invite.is_revoked


def test_unknown_link_cannot_be_revoked(fridge, owner):
    response = client_for(owner).delete(f"{invites_url(fridge)}{uuid.uuid4()}/")

    assert response.status_code == 404
    assert response.json()["code"] == "invite_not_found"


def test_link_of_another_fridge_cannot_be_revoked_here(fridge, owner):
    other_owner = make_user("ivan")
    other_fridge = create_fridge(other_owner, "Квартира")
    invite = create_invite(other_fridge, other_owner, max_uses=1)

    response = client_for(owner).delete(invite_url(fridge, invite))

    assert response.status_code == 404


# --- a guest looks at a link and joins ---


def test_guest_sees_the_link_info(fridge, member):
    invite = create_invite(fridge, member, max_uses=1)

    response = client_for(make_user("petro")).get(info_url(invite))

    assert response.status_code == 200
    assert response.json() == {
        "fridge_name": "Дача",
        "invited_by": "olga",
        "membership_status": None,
    }


def test_link_info_needs_a_login(fridge, owner):
    invite = create_invite(fridge, owner, max_uses=1)

    assert APIClient().get(info_url(invite)).status_code == 401


def test_unknown_link_is_404(owner):
    response = client_for(owner).get("/api/invites/no-such-token/")

    assert response.status_code == 404
    assert response.json()["code"] == "invite_not_found"


def test_unusable_links_answer_410_with_their_own_code(fridge, owner):
    revoked = create_invite(fridge, owner, max_uses=1)
    client_for(owner).delete(invite_url(fridge, revoked))
    expired = create_invite(fridge, owner, max_uses=1)
    FridgeInvite.objects.filter(pk=expired.pk).update(
        expires_at=timezone.now() - timedelta(minutes=1)
    )
    used_up = create_invite(fridge, owner, max_uses=1)
    FridgeInvite.objects.filter(pk=used_up.pk).update(use_count=1)
    guest_client = client_for(make_user("petro"))

    for invite, code in (
        (revoked, "invite_revoked"),
        (expired, "invite_expired"),
        (used_up, "invite_limit_reached"),
    ):
        for response in (
            guest_client.get(info_url(invite)),
            guest_client.post(join_url(invite)),
        ):
            assert response.status_code == 410
            assert response.json()["code"] == code


def test_guest_joins_and_waits_for_approval(fridge, member):
    invite = create_invite(fridge, member, max_uses=2)
    guest = make_user("petro")

    response = client_for(guest).post(join_url(invite))

    invite.refresh_from_db()
    assert response.status_code == 201
    assert response.json()["status"] == "pending"
    assert response.json()["fridge_id"] == str(fridge.pk)
    assert invite.use_count == 1
    assert client_for(guest).get(f"/api/fridges/{fridge.pk}/").status_code == 404
    info = client_for(guest).get(info_url(invite)).json()
    assert info["membership_status"] == "pending"


def test_member_who_joins_again_stays_a_member(fridge, owner, member):
    invite = create_invite(fridge, owner, max_uses=1)

    response = client_for(member).post(join_url(invite))

    invite.refresh_from_db()
    assert response.status_code == 200
    assert response.json()["status"] == "active"
    assert invite.use_count == 0


def test_joining_needs_a_login(fridge, owner):
    invite = create_invite(fridge, owner, max_uses=1)

    assert APIClient().post(join_url(invite)).status_code == 401


# --- answering requests ---


@pytest.fixture
def request_via_member(fridge, member):
    invite = create_invite(fridge, member, max_uses=2)
    guest = make_user("petro")
    return redeem_invite(invite.token, guest)


def test_link_creator_approves_a_request(fridge, member, request_via_member):
    url = member_url(fridge, request_via_member, "approve/")
    response = client_for(member).post(url)

    request_via_member.refresh_from_db()
    assert response.status_code == 204
    assert request_via_member.status == MembershipStatus.ACTIVE
    guest = request_via_member.user
    assert client_for(guest).get(f"/api/fridges/{fridge.pk}/").status_code == 200


def test_member_cannot_approve_a_request_of_somebody_elses_link(fridge, owner, member):
    invite = create_invite(fridge, owner, max_uses=1)
    request_of_owner = redeem_invite(invite.token, make_user("petro"))

    url = member_url(fridge, request_of_owner, "approve/")
    response = client_for(member).post(url)

    request_of_owner.refresh_from_db()
    assert response.status_code == 403
    assert response.json()["code"] == "join_request_creator_only"
    assert request_of_owner.status == MembershipStatus.PENDING


def test_owner_cannot_approve_a_request_of_a_members_link(
    fridge, owner, request_via_member
):
    url = member_url(fridge, request_via_member, "approve/")
    response = client_for(owner).post(url)

    request_via_member.refresh_from_db()
    assert response.status_code == 403
    assert request_via_member.status == MembershipStatus.PENDING


def test_member_cannot_reject_a_request_of_somebody_elses_link(fridge, owner, member):
    invite = create_invite(fridge, owner, max_uses=1)
    request_of_owner = redeem_invite(invite.token, make_user("petro"))

    url = member_url(fridge, request_of_owner, "reject/")
    response = client_for(member).post(url)

    invite.refresh_from_db()
    assert response.status_code == 403
    assert FridgeMembership.objects.filter(pk=request_of_owner.pk).exists()
    assert invite.use_count == 1


def test_rejecting_deletes_the_request_and_lowers_the_counter(
    fridge, member, request_via_member
):
    invite = request_via_member.invite

    url = member_url(fridge, request_via_member, "reject/")
    response = client_for(member).post(url)

    invite.refresh_from_db()
    assert response.status_code == 204
    assert invite.use_count == 0
    assert not FridgeMembership.objects.filter(pk=request_via_member.pk).exists()


def test_rejected_guest_can_ask_again(fridge, member, request_via_member):
    invite = request_via_member.invite
    guest = request_via_member.user
    client_for(member).post(member_url(fridge, request_via_member, "reject/"))

    response = client_for(guest).post(join_url(invite))

    assert response.status_code == 201


def test_a_request_is_answered_once(fridge, member, request_via_member):
    client = client_for(member)
    client.post(member_url(fridge, request_via_member, "approve/"))

    for action in ("approve/", "reject/"):
        response = client.post(member_url(fridge, request_via_member, action))
        assert response.status_code == 404
        assert response.json()["code"] == "join_request_not_found"


def test_unknown_request_is_404(fridge, member):
    response = client_for(member).post(f"{members_url(fridge)}{uuid.uuid4()}/approve/")

    assert response.status_code == 404


def test_outsider_cannot_answer_requests(fridge, request_via_member):
    response = client_for(make_user("ivan")).post(
        member_url(fridge, request_via_member, "approve/")
    )

    assert response.status_code == 404


# --- listing and removing members ---


def test_members_list_shows_active_members_and_own_requests_only(
    fridge, owner, member, request_via_member
):
    other_invite = create_invite(fridge, owner, max_uses=1)
    redeem_invite(other_invite.token, make_user("ivan"))

    member_view = client_for(member).get(members_url(fridge)).json()
    owner_view = client_for(owner).get(members_url(fridge)).json()

    assert [(m["name"], m["status"]) for m in member_view] == [
        ("anna", "active"),
        ("olga", "active"),
        ("petro", "pending"),
    ]
    assert [(m["name"], m["status"]) for m in owner_view] == [
        ("anna", "active"),
        ("olga", "active"),
        ("ivan", "pending"),
    ]
    assert [m["is_you"] for m in member_view] == [False, True, False]
    assert set(member_view[0]) == {
        "id",
        "name",
        "role",
        "status",
        "is_you",
        "joined_at",
    }


def test_owner_removes_a_member(fridge, owner, member):
    membership = FridgeMembership.objects.get(fridge=fridge, user=member)

    response = client_for(owner).delete(member_url(fridge, membership))

    assert response.status_code == 204
    assert not FridgeMembership.objects.filter(pk=membership.pk).exists()
    assert client_for(member).get(f"/api/fridges/{fridge.pk}/").status_code == 404


def test_member_cannot_remove_a_member(fridge, owner, member):
    owner_membership = FridgeMembership.objects.get(fridge=fridge, user=owner)

    response = client_for(member).delete(member_url(fridge, owner_membership))

    assert response.status_code == 403
    assert response.json()["code"] == "fridge_owner_only"


def test_owner_cannot_be_removed(fridge, owner):
    owner_membership = FridgeMembership.objects.get(fridge=fridge, user=owner)

    response = client_for(owner).delete(member_url(fridge, owner_membership))

    assert response.status_code == 409
    assert response.json()["code"] == "owner_cannot_be_removed"


def test_a_pending_request_is_not_removed_as_a_member(
    fridge, owner, request_via_member
):
    response = client_for(owner).delete(member_url(fridge, request_via_member))

    assert response.status_code == 404
    assert response.json()["code"] == "member_not_found"
    assert FridgeMembership.objects.filter(pk=request_via_member.pk).exists()
