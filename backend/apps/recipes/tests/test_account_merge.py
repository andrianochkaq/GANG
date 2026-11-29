import pytest

from apps.accounts.models import User
from apps.accounts.services.merge import merge_accounts
from apps.recipes.models import Recipe, RecipeIngredient
from apps.recipes.services import create_recipe

pytestmark = pytest.mark.django_db


def test_the_recipes_of_the_source_go_to_the_target():
    target = User.objects.create_user("target", phone="+380501234567")
    source = User.objects.create_user("source", telegram_id=123456789)
    recipe = create_recipe(
        source,
        title="Борщ",
        ingredients=[{"name": "Буряк"}],
        steps=[{"text": "Варіть."}],
    )

    merge_accounts(target, source)

    recipe.refresh_from_db()
    assert recipe.user == target
    assert RecipeIngredient.objects.filter(recipe=recipe).count() == 1


def test_the_target_keeps_its_own_recipes():
    target = User.objects.create_user("target", phone="+380501234567")
    source = User.objects.create_user("source", telegram_id=123456789)
    create_recipe(target, title="Мій")
    create_recipe(source, title="З іншого акаунта")

    merge_accounts(target, source)

    titles = Recipe.objects.filter(user=target).values_list("title", flat=True)
    assert sorted(titles) == ["З іншого акаунта", "Мій"]
