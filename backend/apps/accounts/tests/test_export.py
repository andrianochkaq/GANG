import json
from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from apps.accounts.models import User, UserProfile
from apps.accounts.services.export import build_account_export
from apps.fridges.models import FridgeMembership, FridgeRole, MembershipStatus
from apps.fridges.services import create_fridge
from apps.nutrition.models import FoodLog, FoodMeal, WaterLog
from apps.recipes.models import Recipe, RecipeIngredient, RecipeStep

pytestmark = pytest.mark.django_db

EXPORT_URL = "/api/me/export/"
PASSWORD = "correct-horse-battery"
RECIPE_COUNT = 30
WATER_COUNT = 120


def build_client(user):
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(user)}")
    return client


def make_recipe(user, title):
    recipe = Recipe.objects.create(user=user, title=title, servings=2)
    RecipeIngredient.objects.create(
        recipe=recipe, name="Борошно", quantity=Decimal("200"), unit="g", position=1
    )
    RecipeStep.objects.create(recipe=recipe, text="Змішайте все.", position=1)
    return recipe


def make_food_log(user, name="Борщ"):
    return FoodLog.objects.create(
        user=user,
        day=timezone.localdate(),
        meal=FoodMeal.LUNCH,
        name=name,
        amount_g=Decimal("300"),
        kcal_per_100g=Decimal("50"),
        protein_per_100g=Decimal("2"),
        fat_per_100g=Decimal("2"),
        carbs_per_100g=Decimal("6"),
        kcal=Decimal("150"),
        protein_g=Decimal("6"),
        fat_g=Decimal("6"),
        carbs_g=Decimal("18"),
    )


@pytest.fixture
def user():
    return User.objects.create_user(
        "anna",
        email="anna@example.com",
        is_email_verified=True,
        password=PASSWORD,
        phone="+380501234567",
        name="Анна",
    )


@pytest.fixture
def other_user():
    return User.objects.create_user("olga", email="olga@example.com")


def test_export_needs_a_signed_in_user():
    assert APIClient().get(EXPORT_URL).status_code == 401


def test_export_is_a_json_download(user):
    response = build_client(user).get(EXPORT_URL)

    assert response.status_code == 200
    assert response["Content-Type"].startswith("application/json")
    assert (
        response["Content-Disposition"] == 'attachment; filename="freecook-data.json"'
    )


def test_export_holds_the_account_and_the_login_methods(user):
    data = build_client(user).get(EXPORT_URL).json()

    assert data["account"]["nickname"] == "anna"
    assert data["account"]["name"] == "Анна"
    assert data["account"]["email"] == "anna@example.com"
    assert data["account"]["phone"] == "+380501234567"
    assert data["login_methods"] == ["email", "phone"]
    assert data["exported_at"]


def test_export_holds_the_profile_settings(user):
    UserProfile.objects.create(user=user, weight_kg=Decimal("60"), water_goal_ml=2500)

    data = build_client(user).get(EXPORT_URL).json()

    assert data["profile"]["water_goal_ml"] == 2500
    assert data["profile"]["weight_kg"] == "60.0"


def test_export_does_not_make_a_missing_profile(user):
    data = build_client(user).get(EXPORT_URL).json()

    assert data["profile"] is None
    assert not UserProfile.objects.filter(user=user).exists()


def test_export_never_holds_the_password(user):
    body = build_client(user).get(EXPORT_URL).content.decode()

    assert user.password not in body
    assert PASSWORD not in body
    assert "password" not in json.loads(body)["account"]


def test_export_holds_every_recipe_with_ingredients_and_steps(user):
    for number in range(RECIPE_COUNT):
        make_recipe(user, f"Рецепт {number}")

    data = build_client(user).get(EXPORT_URL).json()

    assert len(data["recipes"]) == RECIPE_COUNT
    recipe = data["recipes"][0]
    assert recipe["ingredients"][0]["name"] == "Борошно"
    assert recipe["steps"][0]["text"] == "Змішайте все."


def test_export_holds_every_food_and_water_entry(user):
    for number in range(RECIPE_COUNT):
        make_food_log(user, f"Страва {number}")
    now = timezone.now()
    WaterLog.objects.bulk_create(
        [
            WaterLog(user=user, amount_ml=200, logged_at=now - timedelta(hours=number))
            for number in range(WATER_COUNT)
        ]
    )

    data = build_client(user).get(EXPORT_URL).json()

    assert len(data["food_logs"]) == RECIPE_COUNT
    assert len(data["water_logs"]) == WATER_COUNT


def test_export_leaves_out_what_belongs_to_other_people(user, other_user):
    make_recipe(other_user, "Чужий рецепт")
    make_food_log(other_user)
    WaterLog.objects.create(user=other_user, amount_ml=300)

    data = build_client(user).get(EXPORT_URL).json()

    assert data["recipes"] == []
    assert data["food_logs"] == []
    assert data["water_logs"] == []


def test_export_lists_the_fridges_of_the_user_without_other_members(user, other_user):
    # Every new user also gets a default fridge, so there is more than one.
    fridge = create_fridge(user, "Дача")
    FridgeMembership.objects.create(
        fridge=fridge, user=other_user, status=MembershipStatus.ACTIVE
    )
    strangers_fridge = create_fridge(other_user, "Чужий")

    data = build_client(user).get(EXPORT_URL).json()

    own_ids = {
        str(pk) for pk in user.fridge_memberships.values_list("fridge_id", flat=True)
    }
    assert {entry["id"] for entry in data["fridges"]} == own_ids
    assert str(strangers_fridge.pk) not in own_ids
    entry = next(entry for entry in data["fridges"] if entry["id"] == str(fridge.pk))
    assert entry["name"] == "Дача"
    assert entry["role"] == FridgeRole.OWNER
    assert entry["status"] == MembershipStatus.ACTIVE
    assert "olga" not in json.dumps(data)


def test_build_account_export_can_be_written_as_json(user):
    make_recipe(user, "Борщ")
    make_food_log(user)
    create_fridge(user, "Дача")

    text = json.dumps(build_account_export(user), ensure_ascii=False)

    assert "Борщ" in text
