from django.urls import path
from rest_framework.routers import SimpleRouter

from .views import (
    FridgeInviteDetailView,
    FridgeInviteListView,
    FridgeMemberDetailView,
    FridgeMemberListView,
    FridgeViewSet,
    InviteInfoView,
    InviteJoinView,
    JoinRequestApproveView,
    JoinRequestRejectView,
)

router = SimpleRouter()
router.register("fridges", FridgeViewSet, basename="fridge")

urlpatterns = [
    path(
        "fridges/<uuid:fridge_id>/invites/",
        FridgeInviteListView.as_view(),
        name="fridge-invite-list",
    ),
    path(
        "fridges/<uuid:fridge_id>/invites/<uuid:invite_id>/",
        FridgeInviteDetailView.as_view(),
        name="fridge-invite-detail",
    ),
    path(
        "fridges/<uuid:fridge_id>/members/",
        FridgeMemberListView.as_view(),
        name="fridge-member-list",
    ),
    path(
        "fridges/<uuid:fridge_id>/members/<uuid:membership_id>/",
        FridgeMemberDetailView.as_view(),
        name="fridge-member-detail",
    ),
    path(
        "fridges/<uuid:fridge_id>/members/<uuid:membership_id>/approve/",
        JoinRequestApproveView.as_view(),
        name="fridge-member-approve",
    ),
    path(
        "fridges/<uuid:fridge_id>/members/<uuid:membership_id>/reject/",
        JoinRequestRejectView.as_view(),
        name="fridge-member-reject",
    ),
    path("invites/<str:token>/", InviteInfoView.as_view(), name="invite-info"),
    path("invites/<str:token>/join/", InviteJoinView.as_view(), name="invite-join"),
]

urlpatterns += router.urls
