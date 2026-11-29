"""Fridges models: a fridge and who may use it.

A fridge has one owner and any number of members. The owner is also a
member, with the role ``owner``. A member is either ``active`` (may use
the fridge) or ``pending`` (asked to join, not approved yet). A pending
member remembers the invitation link the request came through
(``invite``); only the creator of that link may answer it. Only active
members may see a fridge; the rule lives in ``permissions.py``.
"""

import secrets
import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone

INVITE_TOKEN_BYTES = 24


class FridgeRole(models.TextChoices):
    """What a member may do in a fridge."""

    OWNER = "owner", "Власник"
    MEMBER = "member", "Учасник"


class MembershipStatus(models.TextChoices):
    """Whether a member may already use the fridge."""

    ACTIVE = "active", "Активний"
    PENDING = "pending", "Очікує підтвердження"


def generate_invite_token():
    """Return a random URL-safe token for an invitation link."""
    return secrets.token_urlsafe(INVITE_TOKEN_BYTES)


class FridgeQuerySet(models.QuerySet):
    def visible_to(self, user):
        """Keep only the fridges where the user is an active member."""
        return self.filter(
            memberships__user=user,
            memberships__status=MembershipStatus.ACTIVE,
        )


class Fridge(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="owned_fridges",
    )
    created_at = models.DateTimeField(default=timezone.now)

    objects = FridgeQuerySet.as_manager()

    def __str__(self):
        return self.name


class FridgeMembership(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    fridge = models.ForeignKey(
        Fridge,
        on_delete=models.CASCADE,
        related_name="memberships",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="fridge_memberships",
    )
    role = models.CharField(
        max_length=6,
        choices=FridgeRole.choices,
        default=FridgeRole.MEMBER,
    )
    status = models.CharField(
        max_length=7,
        choices=MembershipStatus.choices,
        default=MembershipStatus.PENDING,
    )
    invite = models.ForeignKey(
        "FridgeInvite",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="requests",
    )
    joined_at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["fridge", "user"],
                name="fridges_membership_unique_user",
            ),
        ]

    def __str__(self):
        return f"{self.user} in {self.fridge} ({self.role}, {self.status})"


class FridgeInvite(models.Model):
    """An invitation link that lets a limited number of people join a fridge.

    A link is valid while it is not revoked, not expired and used fewer
    times than ``max_uses``. Every link keeps its own counter. A link
    without ``expires_at`` never expires.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    fridge = models.ForeignKey(
        Fridge,
        on_delete=models.CASCADE,
        related_name="invites",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="created_fridge_invites",
    )
    token = models.CharField(
        max_length=64,
        unique=True,
        default=generate_invite_token,
        editable=False,
    )
    max_uses = models.PositiveIntegerField()
    use_count = models.PositiveIntegerField(default=0)
    expires_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(max_uses__gte=1),
                name="fridges_invite_max_uses_positive",
            ),
            models.CheckConstraint(
                condition=models.Q(use_count__lte=models.F("max_uses")),
                name="fridges_invite_use_count_within_max_uses",
            ),
        ]

    def __str__(self):
        return f"Invite to {self.fridge} ({self.use_count}/{self.max_uses})"

    @property
    def is_revoked(self):
        return self.revoked_at is not None

    @property
    def is_expired(self):
        return self.expires_at is not None and self.expires_at <= timezone.now()

    @property
    def has_uses_left(self):
        return self.use_count < self.max_uses

    @property
    def is_valid(self):
        """Whether the link can still be used to join the fridge."""
        return not self.is_revoked and not self.is_expired and self.has_uses_left
