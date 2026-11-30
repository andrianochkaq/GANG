"""Everything the app keeps about a person, as one JSON-ready dictionary.

``build_account_export`` is what the person downloads before they leave,
or to see what is stored. It holds the account and the profile, the ways
of signing in, every recipe, every food and water entry, and the fridges
the person belongs to (their own place in each, nothing about the other
members). It never holds the password or anything secret.

The recipes and the logs use the serializers of the API, so the file
reads like the answers the app already gets.
"""

from django.utils import timezone

from apps.accounts.models import UserProfile
from apps.accounts.serializers import ProfileSerializer
from apps.accounts.services.linking import list_login_methods
from apps.fridges.models import FridgeMembership
from apps.nutrition.models import FoodLog, WaterLog
from apps.nutrition.serializers import FoodLogSerializer, WaterEntrySerializer
from apps.recipes.models import Recipe
from apps.recipes.serializers import RecipeSerializer


def build_account_export(user):
    """Return the data of ``user`` as a dictionary of plain values."""
    return {
        "exported_at": timezone.now().isoformat(),
        "account": _export_account(user),
        "profile": _export_profile(user),
        "login_methods": list_login_methods(user),
        "recipes": _export_recipes(user),
        "food_logs": FoodLogSerializer(
            FoodLog.objects.filter(user=user), many=True
        ).data,
        "water_logs": WaterEntrySerializer(
            WaterLog.objects.filter(user=user), many=True
        ).data,
        "fridges": _export_fridges(user),
    }


def _export_account(user):
    last_login = user.last_login
    return {
        "id": str(user.pk),
        "nickname": user.nickname,
        "name": user.name,
        "email": user.email,
        "is_email_verified": user.is_email_verified,
        "phone": user.phone,
        "telegram_id": user.telegram_id,
        "gender": user.gender,
        "theme_color": user.theme_color,
        "is_onboarding_done": user.is_onboarding_done,
        "last_login": last_login.isoformat() if last_login is not None else None,
    }


def _export_profile(user):
    # Read without making one: an export must not change anything.
    profile = UserProfile.objects.filter(user=user).select_related("user").first()
    if profile is None:
        return None
    return ProfileSerializer(profile).data


def _export_recipes(user):
    recipes = Recipe.objects.filter(user=user).prefetch_related("ingredients", "steps")
    return RecipeSerializer(recipes.order_by("created_at", "pk"), many=True).data


def _export_fridges(user):
    memberships = (
        FridgeMembership.objects.filter(user=user)
        .select_related("fridge")
        .order_by("joined_at", "pk")
    )
    return [
        {
            "id": str(membership.fridge_id),
            "name": membership.fridge.name,
            "role": membership.role,
            "status": membership.status,
            "joined_at": membership.joined_at.isoformat(),
        }
        for membership in memberships
    ]
