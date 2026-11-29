"""Serializers of the fridges API."""

from django.conf import settings
from rest_framework import serializers

from .models import Fridge, FridgeInvite, FridgeMembership, FridgeRole

FRIDGE_NAME_MAX_LENGTH = 100
INVITE_MAX_USES_LIMIT = 100


class FridgeNameSerializer(serializers.Serializer):
    """The name a fridge is created with or renamed to."""

    name = serializers.CharField(max_length=FRIDGE_NAME_MAX_LENGTH)


class FridgeSerializer(serializers.ModelSerializer):
    """A fridge as the signed-in user sees it.

    The queryset must carry ``member_count`` and ``product_count``
    (``annotate_fridge_summary``) and the context must carry the user and
    ``current_fridge_id``.
    """

    role = serializers.SerializerMethodField()
    member_count = serializers.IntegerField(read_only=True)
    product_count = serializers.IntegerField(read_only=True)
    is_current = serializers.SerializerMethodField()

    class Meta:
        model = Fridge
        fields = [
            "id",
            "name",
            "role",
            "member_count",
            "product_count",
            "is_current",
            "created_at",
        ]
        read_only_fields = fields

    def get_role(self, fridge) -> str:
        user = self.context["request"].user
        return FridgeRole.OWNER if fridge.owner_id == user.pk else FridgeRole.MEMBER

    def get_is_current(self, fridge) -> bool:
        return fridge.pk == self.context["current_fridge_id"]


class InviteCreateSerializer(serializers.Serializer):
    """How many people a new invitation link lets in."""

    max_uses = serializers.IntegerField(min_value=1, max_value=INVITE_MAX_USES_LIMIT)


class InviteSerializer(serializers.ModelSerializer):
    """An invitation link as its creator or the owner sees it."""

    url = serializers.SerializerMethodField()
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = FridgeInvite
        fields = [
            "id",
            "token",
            "url",
            "max_uses",
            "use_count",
            "expires_at",
            "created_by",
            "created_by_name",
            "created_at",
        ]
        read_only_fields = fields

    def get_url(self, invite) -> str:
        return f"{settings.FRONTEND_URL.rstrip('/')}/join/{invite.token}"

    def get_created_by_name(self, invite) -> str:
        return invite.created_by.name or invite.created_by.nickname


class InviteInfoSerializer(serializers.Serializer):
    """What a guest sees about a link before joining.

    The context carries the membership of the guest in the fridge, or
    ``None``.
    """

    fridge_name = serializers.CharField(source="fridge.name")
    invited_by = serializers.SerializerMethodField()
    membership_status = serializers.SerializerMethodField()

    def get_invited_by(self, invite) -> str:
        return invite.created_by.name or invite.created_by.nickname

    def get_membership_status(self, invite) -> str | None:
        membership = self.context["membership"]
        return None if membership is None else membership.status


class JoinResultSerializer(serializers.ModelSerializer):
    """The place of the guest in the fridge after joining."""

    fridge_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = FridgeMembership
        fields = ["id", "fridge_id", "status"]
        read_only_fields = fields


class MemberSerializer(serializers.ModelSerializer):
    """A member of the fridge, or a request waiting for approval."""

    name = serializers.SerializerMethodField()
    is_you = serializers.SerializerMethodField()

    class Meta:
        model = FridgeMembership
        fields = ["id", "name", "role", "status", "is_you", "joined_at"]
        read_only_fields = fields

    def get_name(self, membership) -> str:
        return membership.user.name or membership.user.nickname

    def get_is_you(self, membership) -> bool:
        return membership.user_id == self.context["request"].user.pk
