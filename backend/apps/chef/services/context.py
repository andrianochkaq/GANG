"""What the Chef knows about the person and the fridge.

``build_chef_context`` collects everything one request to the model needs
besides the chat itself: who is asking (name and gender, so the Chef uses
the right Ukrainian forms), the food of the fridge with quantities and
expiry dates, the Use First items (most urgent first) and, when the person
has switched calorie tracking on, their nutrition goal.
"""

from apps.products.models import FridgeItem
from apps.products.services.use_first import list_use_first_items

MAX_CONTEXT_ITEMS = 100
MAX_USE_FIRST_ITEMS = 10


def build_chef_context(conversation):
    """Return the JSON-ready context of ``conversation``."""
    user = conversation.user
    items = FridgeItem.objects.filter(fridge=conversation.fridge)
    use_first = list_use_first_items(items)[:MAX_USE_FIRST_ITEMS]
    return {
        "user": {"name": user.name or user.nickname, "gender": user.gender},
        "fridge_items": [
            describe_item(item)
            for item in items.order_by("name", "id")[:MAX_CONTEXT_ITEMS]
        ],
        "use_first": [describe_item(item) for item in use_first],
        "nutrition_goal": read_nutrition_goal(user),
    }


def describe_item(item):
    """One fridge item as the model sees it."""
    return {
        "name": item.name,
        "quantity": f"{item.quantity.normalize():f}",
        "unit": item.unit,
        "expires_at": item.expires_at.isoformat() if item.expires_at else None,
    }


def read_nutrition_goal(user):
    """Return the user's calorie goal, or ``None`` when it is not enabled.

    The goal lives in the user's profile (``docs/architecture.md``,
    ``USER_PROFILE``): ``is_calories_enabled``, ``kcal_goal`` and ``goal``
    (``lose``, ``maintain`` or ``gain``). Until a profile exists there is
    no goal and the Chef simply does not mention one.
    """
    profile = getattr(user, "profile", None)
    if profile is None or not profile.is_calories_enabled or not profile.kcal_goal:
        return None
    return {"kcal_goal": profile.kcal_goal, "goal": profile.goal}
