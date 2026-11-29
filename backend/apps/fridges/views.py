"""The fridges API: fridges, invitation links, join requests and members.

Everything under ``/api/fridges/<fridge_id>/`` is scoped to the fridges where
the user is an active member, and anybody else gets 404 (``IsFridgeMember``).
Renaming, deleting and removing members are for the owner only: a member who
sees the fridge gets 403. Only the creator of a link answers the requests
that came through it.

A guest uses the links under ``/api/invites/<token>/``: any signed-in user
may look at a link and join with it.
"""

from drf_spectacular.utils import extend_schema
from rest_framework import mixins, status
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.viewsets import GenericViewSet

from apps.accounts.serializers import ApiErrorSerializer
from apps.accounts.views.responses import (
    build_error_response,
    build_validation_error_response,
)

from .models import Fridge, MembershipStatus
from .permissions import IsFridgeMember
from .serializers import (
    FridgeNameSerializer,
    FridgeSerializer,
    InviteCreateSerializer,
    InviteInfoSerializer,
    InviteSerializer,
    JoinResultSerializer,
    MemberSerializer,
)
from .services import (
    FridgeHasMembersError,
    InviteExpiredError,
    InviteLimitReachedError,
    InviteNotFoundError,
    InviteNotInFridgeError,
    InviteRevokedError,
    InviteRevokeNotAllowedError,
    JoinRequestNotAllowedError,
    JoinRequestNotFoundError,
    MemberNotFoundError,
    OwnerCannotBeRemovedError,
    OwnerCannotLeaveError,
    annotate_fridge_summary,
    approve_join_request,
    create_fridge,
    create_invite,
    delete_fridge,
    find_current_fridge_id,
    find_invite,
    leave_fridge,
    list_invites,
    list_members,
    preview_invite,
    redeem_invite,
    reject_join_request,
    remove_member,
    revoke_invite_as,
    select_fridge,
)


class FridgeViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    GenericViewSet,
):
    permission_classes = [IsFridgeMember]
    serializer_class = FridgeSerializer
    pagination_class = None
    lookup_url_kwarg = "fridge_id"
    lookup_value_regex = "[0-9a-fA-F-]{36}"
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        fridges = Fridge.objects.visible_to(self.request.user)
        return annotate_fridge_summary(fridges).order_by("created_at", "pk")

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["current_fridge_id"] = find_current_fridge_id(self.request.user)
        return context

    @extend_schema(
        request=FridgeNameSerializer,
        responses={
            201: FridgeSerializer,
            400: ApiErrorSerializer,
        },
        summary="Create a fridge; the user becomes its owner",
    )
    def create(self, request):
        serializer = FridgeNameSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        fridge = create_fridge(request.user, serializer.validated_data["name"])
        return self._build_fridge_response(fridge, status.HTTP_201_CREATED)

    @extend_schema(
        request=FridgeNameSerializer,
        responses={
            200: FridgeSerializer,
            400: ApiErrorSerializer,
            403: ApiErrorSerializer,
        },
        summary="Rename a fridge (owner only)",
    )
    def partial_update(self, request, fridge_id):
        fridge = self.get_object()
        if fridge.owner_id != request.user.pk:
            return _build_owner_only_response()
        serializer = FridgeNameSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        fridge.name = serializer.validated_data["name"]
        fridge.save(update_fields=["name"])
        return self._build_fridge_response(fridge, status.HTTP_200_OK)

    @extend_schema(
        responses={
            204: None,
            403: ApiErrorSerializer,
            409: ApiErrorSerializer,
        },
        summary="Delete a fridge that has no other members (owner only)",
    )
    def destroy(self, request, fridge_id):
        fridge = self.get_object()
        if fridge.owner_id != request.user.pk:
            return _build_owner_only_response()
        try:
            delete_fridge(fridge)
        except FridgeHasMembersError:
            return build_error_response(
                "fridge_has_members",
                "У холодильнику є інші учасники. "
                "Видалити його можна, коли вони його залишать.",
                status.HTTP_409_CONFLICT,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)

    @extend_schema(
        request=None,
        responses={204: None, 409: ApiErrorSerializer},
        summary="Leave a fridge (a member; the owner cannot)",
    )
    @action(detail=True, methods=["post"], url_path="leave")
    def leave(self, request, fridge_id):
        fridge = self.get_object()
        try:
            leave_fridge(request.user, fridge)
        except OwnerCannotLeaveError:
            return build_error_response(
                "owner_cannot_leave",
                "Власник не може залишити холодильник. "
                "Видаліть його, коли в ньому нікого не залишиться.",
                status.HTTP_409_CONFLICT,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)

    @extend_schema(
        request=None,
        responses={200: FridgeSerializer},
        summary="Remember the fridge as the one the user works in",
    )
    @action(detail=True, methods=["post"], url_path="select")
    def select(self, request, fridge_id):
        fridge = self.get_object()
        select_fridge(request.user, fridge)
        return self._build_fridge_response(fridge, status.HTTP_200_OK)

    def _build_fridge_response(self, fridge, http_status):
        # Load it again with the counts that the serializer shows.
        fridge = self.get_queryset().get(pk=fridge.pk)
        serializer = self.get_serializer(fridge)
        return Response(serializer.data, status=http_status)


def _build_owner_only_response():
    return build_error_response(
        "fridge_owner_only",
        "Це може зробити лише власник холодильника.",
        status.HTTP_403_FORBIDDEN,
    )


class FridgeInviteListView(APIView):
    """Create invitation links and list the working ones."""

    permission_classes = [IsFridgeMember]

    @extend_schema(
        responses={200: InviteSerializer(many=True)},
        summary="Working links: the owner sees all, a member their own",
    )
    def get(self, request, fridge_id):
        fridge = _find_fridge(fridge_id)
        invites = list_invites(fridge, request.user)
        return Response(InviteSerializer(invites, many=True).data)

    @extend_schema(
        request=InviteCreateSerializer,
        responses={201: InviteSerializer, 400: ApiErrorSerializer},
        summary="Create an invitation link (any active member)",
    )
    def post(self, request, fridge_id):
        fridge = _find_fridge(fridge_id)
        serializer = InviteCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        invite = create_invite(
            fridge,
            request.user,
            max_uses=serializer.validated_data["max_uses"],
        )
        return Response(InviteSerializer(invite).data, status=status.HTTP_201_CREATED)


class FridgeInviteDetailView(APIView):
    """Revoke one invitation link."""

    permission_classes = [IsFridgeMember]

    @extend_schema(
        responses={204: None, 403: ApiErrorSerializer, 404: ApiErrorSerializer},
        summary="Revoke a link (its creator or the owner)",
    )
    def delete(self, request, fridge_id, invite_id):
        fridge = _find_fridge(fridge_id)
        try:
            invite = find_invite(fridge, invite_id)
        except InviteNotInFridgeError:
            return build_error_response(
                "invite_not_found",
                "Такого запрошення немає.",
                status.HTTP_404_NOT_FOUND,
            )
        try:
            revoke_invite_as(invite, request.user)
        except InviteRevokeNotAllowedError:
            return build_error_response(
                "invite_creator_only",
                "Скасувати запрошення може лише той, хто його створив, "
                "або власник холодильника.",
                status.HTTP_403_FORBIDDEN,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)


class FridgeMemberListView(APIView):
    """List the members and the requests the user may answer."""

    permission_classes = [IsFridgeMember]

    @extend_schema(
        responses={200: MemberSerializer(many=True)},
        summary="Active members and the requests that came through own links",
    )
    def get(self, request, fridge_id):
        fridge = _find_fridge(fridge_id)
        members = list_members(fridge, request.user)
        serializer = MemberSerializer(
            members,
            many=True,
            context={"request": request},
        )
        return Response(serializer.data)


class FridgeMemberDetailView(APIView):
    """Remove a member from the fridge."""

    permission_classes = [IsFridgeMember]

    @extend_schema(
        responses={
            204: None,
            403: ApiErrorSerializer,
            404: ApiErrorSerializer,
            409: ApiErrorSerializer,
        },
        summary="Remove a member (owner only)",
    )
    def delete(self, request, fridge_id, membership_id):
        fridge = _find_fridge(fridge_id)
        if fridge.owner_id != request.user.pk:
            return _build_owner_only_response()
        try:
            remove_member(fridge, membership_id)
        except MemberNotFoundError:
            return _build_member_not_found_response()
        except OwnerCannotBeRemovedError:
            return build_error_response(
                "owner_cannot_be_removed",
                "Власника не можна видалити з холодильника.",
                status.HTTP_409_CONFLICT,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)


class JoinRequestAnswerView(APIView):
    """Approve or reject a request; ``answer`` is a function of the service."""

    permission_classes = [IsFridgeMember]
    answer = None

    def post(self, request, fridge_id, membership_id):
        fridge = _find_fridge(fridge_id)
        try:
            self.answer(fridge, membership_id, request.user)
        except JoinRequestNotFoundError:
            return build_error_response(
                "join_request_not_found",
                "Такого запиту немає або на нього вже відповіли.",
                status.HTTP_404_NOT_FOUND,
            )
        except JoinRequestNotAllowedError:
            return build_error_response(
                "join_request_creator_only",
                "На запит може відповісти лише той, хто створив посилання, "
                "за яким його надіслано.",
                status.HTTP_403_FORBIDDEN,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)


class JoinRequestApproveView(JoinRequestAnswerView):
    answer = staticmethod(approve_join_request)

    @extend_schema(
        request=None,
        responses={204: None, 403: ApiErrorSerializer, 404: ApiErrorSerializer},
        summary="Approve a join request (the creator of its link)",
    )
    def post(self, request, fridge_id, membership_id):
        return super().post(request, fridge_id, membership_id)


class JoinRequestRejectView(JoinRequestAnswerView):
    answer = staticmethod(reject_join_request)

    @extend_schema(
        request=None,
        responses={204: None, 403: ApiErrorSerializer, 404: ApiErrorSerializer},
        summary="Reject a join request and free its place on the link",
    )
    def post(self, request, fridge_id, membership_id):
        return super().post(request, fridge_id, membership_id)


class InviteInfoView(APIView):
    """What a guest sees about a link."""

    permission_classes = [IsAuthenticated]

    @extend_schema(
        responses={
            200: InviteInfoSerializer,
            404: ApiErrorSerializer,
            410: ApiErrorSerializer,
        },
        summary="Look at an invitation link before joining",
    )
    def get(self, request, token):
        try:
            invite, membership = preview_invite(token, request.user)
        except (
            InviteNotFoundError,
            InviteRevokedError,
            InviteExpiredError,
            InviteLimitReachedError,
        ) as error:
            return _build_unusable_invite_response(error)
        serializer = InviteInfoSerializer(invite, context={"membership": membership})
        return Response(serializer.data)


class InviteJoinView(APIView):
    """Join a fridge with a link."""

    permission_classes = [IsAuthenticated]

    @extend_schema(
        request=None,
        responses={
            200: JoinResultSerializer,
            201: JoinResultSerializer,
            404: ApiErrorSerializer,
            410: ApiErrorSerializer,
        },
        summary="Ask to join; the creator of the link approves",
    )
    def post(self, request, token):
        try:
            membership = redeem_invite(token, request.user)
        except (
            InviteNotFoundError,
            InviteRevokedError,
            InviteExpiredError,
            InviteLimitReachedError,
        ) as error:
            return _build_unusable_invite_response(error)
        is_waiting = membership.status == MembershipStatus.PENDING
        return Response(
            JoinResultSerializer(membership).data,
            status=status.HTTP_201_CREATED if is_waiting else status.HTTP_200_OK,
        )


def _find_fridge(fridge_id):
    """Load the fridge; ``IsFridgeMember`` has already checked the user."""
    return Fridge.objects.get(pk=fridge_id)


def _build_member_not_found_response():
    return build_error_response(
        "member_not_found",
        "Такого учасника немає.",
        status.HTTP_404_NOT_FOUND,
    )


_UNUSABLE_INVITE_ANSWERS = {
    InviteNotFoundError: (
        "invite_not_found",
        "Таке запрошення не знайдено.",
        status.HTTP_404_NOT_FOUND,
    ),
    InviteRevokedError: (
        "invite_revoked",
        "Запрошення скасовано.",
        status.HTTP_410_GONE,
    ),
    InviteExpiredError: (
        "invite_expired",
        "Запрошення більше не дійсне.",
        status.HTTP_410_GONE,
    ),
    InviteLimitReachedError: (
        "invite_limit_reached",
        "Це запрошення вже використали.",
        status.HTTP_410_GONE,
    ),
}


def _build_unusable_invite_response(error):
    code, detail, http_status = _UNUSABLE_INVITE_ANSWERS[type(error)]
    return build_error_response(code, detail, http_status)
