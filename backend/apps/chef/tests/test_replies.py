import pytest

from apps.chef.models import ChefConversation
from apps.chef.services import replies
from apps.chef.services.replies import (
    ChefUnavailableError,
    build_chef_reply,
    read_chef_reply,
)
from apps.fridges.services import create_fridge
from apps.products.tests.factories import make_category, make_item, make_user
from core.ai.client import AiNotConfiguredError, AiRequestError, AiResponseError

pytestmark = pytest.mark.django_db

GOOD_RECIPE = {
    "title": "Омлет",
    "servings": 1,
    "minutes": 10,
    "ingredients": [{"name": "яйця", "quantity": 3, "unit": "шт", "in_fridge": True}],
    "steps": ["Збий яйця."],
    "missing_items": [],
    "taste_warning": None,
    "kcal": 280,
    "protein_g": 19,
    "fat_g": 21,
    "carbs_g": 2,
}
PANCAKES = {
    "title": "Млинці",
    "servings": 2,
    "minutes": 25,
    "ingredients": [
        {"name": "яйця", "quantity": 2, "unit": "шт", "in_fridge": True},
        {"name": "молоко", "quantity": 300, "unit": "мл", "in_fridge": True},
        {"name": "борошно", "quantity": 150, "unit": "г", "in_fridge": True},
        {"name": "цукор", "quantity": 20, "unit": "г", "in_fridge": False},
    ],
    "steps": ["Змішай усе.", "Смаж по 2 хвилини з кожного боку."],
    "missing_items": ["цукор"],
    "taste_warning": "Без цукру млинці вийдуть прісними.",
    "kcal": 320,
    "protein_g": 12,
    "fat_g": 9.5,
    "carbs_g": 45,
}


@pytest.fixture
def conversation():
    user = make_user("anna")
    return ChefConversation.objects.create(
        user=user, fridge=create_fridge(user, "Дача")
    )


@pytest.fixture
def ask_model(monkeypatch):
    """Replace the AI call; ``answers`` are returned (or raised) one by one."""
    state = {"answers": [], "calls": []}

    def fake_generate(**kwargs):
        state["calls"].append(kwargs)
        answer = state["answers"].pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(replies, "generate_json_from_messages", fake_generate)
    return state


def test_build_chef_reply_returns_text_and_recipes(conversation, ask_model):
    ask_model["answers"] = [{"text": "Зроби омлет.", "recipes": [GOOD_RECIPE]}]

    reply = build_chef_reply(conversation, [], "Що з яєць?")

    assert reply.text == "Зроби омлет."
    assert reply.recipes == [GOOD_RECIPE]


def test_build_chef_reply_allows_an_answer_without_recipes(conversation, ask_model):
    ask_model["answers"] = [{"text": "Привіт!"}]

    assert build_chef_reply(conversation, [], "Привіт").recipes == []


def test_build_chef_reply_asks_again_after_a_wrong_shape(conversation, ask_model):
    ask_model["answers"] = [{"reply": "wrong"}, {"text": "Добре."}]

    reply = build_chef_reply(conversation, [], "Привіт")

    assert reply.text == "Добре."
    assert len(ask_model["calls"]) == 2


def test_build_chef_reply_asks_again_after_a_non_json_answer(conversation, ask_model):
    ask_model["answers"] = [AiResponseError("no json"), {"text": "Добре."}]

    assert build_chef_reply(conversation, [], "Привіт").text == "Добре."


def test_build_chef_reply_falls_back_to_plain_text(conversation, ask_model):
    bad_recipe = {**GOOD_RECIPE, "title": ""}
    answer = {"text": "Ось ідея.", "recipes": [bad_recipe]}
    ask_model["answers"] = [answer, answer]

    reply = build_chef_reply(conversation, [], "Привіт")

    assert reply.text == "Ось ідея."
    assert reply.recipes == []
    assert len(ask_model["calls"]) == 2


def test_build_chef_reply_fails_when_nothing_is_usable(conversation, ask_model):
    ask_model["answers"] = [{"recipes": []}, AiResponseError("no json")]

    with pytest.raises(ChefUnavailableError):
        build_chef_reply(conversation, [], "Привіт")


def test_build_chef_reply_does_not_retry_when_the_ai_is_off(conversation, ask_model):
    ask_model["answers"] = [AiNotConfiguredError("off")]

    with pytest.raises(ChefUnavailableError):
        build_chef_reply(conversation, [], "Привіт")


def test_build_chef_reply_does_not_retry_a_provider_failure(conversation, ask_model):
    ask_model["answers"] = [AiRequestError("down")]

    with pytest.raises(ChefUnavailableError):
        build_chef_reply(conversation, [], "Привіт")

    assert len(ask_model["calls"]) == 1


def test_the_model_gets_the_fridge_and_the_user_id(conversation, ask_model):
    dairy = make_category("dairy", "Молочне")
    make_item(conversation.fridge, dairy, name="Кефір", quantity="900", unit="ml")
    ask_model["answers"] = [{"text": "Ок"}]

    build_chef_reply(conversation, [], "Що приготувати?")

    call = ask_model["calls"][0]
    assert call["feature"] == "chef"
    assert call["user_id"] == conversation.user_id
    assert "Кефір" in call["system_prompt"]
    assert "Привітик" not in call["system_prompt"]
    assert "Ти — AI-кухар" in call["system_prompt"]


def test_the_model_gets_the_history_without_the_leading_greeting(
    conversation, ask_model
):
    from apps.chef.models import ChefMessage, ChefMessageRole

    history = [
        ChefMessage(role=ChefMessageRole.ASSISTANT, text="Привітик!"),
        ChefMessage(role=ChefMessageRole.USER, text="Щось легке"),
        ChefMessage(role=ChefMessageRole.ASSISTANT, text="Салат?"),
    ]
    ask_model["answers"] = [{"text": "Ок"}]

    build_chef_reply(conversation, history, "Так")

    assert ask_model["calls"][0]["messages"] == [
        {"role": "user", "content": "Щось легке"},
        {"role": "assistant", "content": "Салат?"},
        {"role": "user", "content": "Так"},
    ]


@pytest.mark.parametrize(
    "data",
    [
        {"text": ""},
        {"text": 5},
        {"text": "ok", "recipes": "none"},
        {"text": "ok", "recipes": [GOOD_RECIPE] * 4},
        {"text": "ok", "recipes": ["soup"]},
        {"text": "ok", "recipes": [{**GOOD_RECIPE, "steps": "no"}]},
        {"text": "ok", "recipes": [{"title": "Омлет", "steps": ["a"]}]},
        {"text": "ok", "recipes": [{**GOOD_RECIPE, "minutes": "ten"}]},
        {"text": "ok", "recipes": [{**GOOD_RECIPE, "minutes": True}]},
        {"text": "ok", "recipes": [{**GOOD_RECIPE, "ingredients": [{"name": ""}]}]},
        {
            "text": "ok",
            "recipes": [
                {**GOOD_RECIPE, "ingredients": [{"name": "a", "quantity": "x"}]}
            ],
        },
    ],
)
def test_read_chef_reply_rejects_a_wrong_shape(data):
    assert read_chef_reply(data) is None


def test_read_chef_reply_keeps_only_the_known_recipe_fields():
    recipe = {**GOOD_RECIPE, "calories": 900}

    reply = read_chef_reply({"text": "ok", "recipes": [recipe]})

    assert reply.recipes == [GOOD_RECIPE]


def test_a_recipe_with_a_missing_item_and_a_taste_warning_is_kept(
    conversation, ask_model
):
    dairy = make_category("dairy", "Молочне")
    make_item(conversation.fridge, dairy, name="Яйця", quantity="6", unit="pcs")
    make_item(conversation.fridge, dairy, name="Молоко", quantity="1", unit="l")
    make_item(conversation.fridge, dairy, name="Борошно", quantity="1", unit="kg")
    ask_model["answers"] = [{"text": "Є ідея.", "recipes": [PANCAKES]}]

    reply = build_chef_reply(conversation, [], "Що приготувати?")

    recipe = reply.recipes[0]
    assert recipe["missing_items"] == ["цукор"]
    assert recipe["taste_warning"] == "Без цукру млинці вийдуть прісними."
    data = ask_model["calls"][0]["system_prompt"].split("Дані (JSON):")[1]
    assert "Яйця" in data and "Борошно" in data and "цукор" not in data


def test_an_invalid_recipe_is_asked_again_once_then_shown_as_text(
    conversation, ask_model
):
    broken = {"text": "Ось млинці.", "recipes": [{**PANCAKES, "servings": 0}]}
    ask_model["answers"] = [broken, broken]

    reply = build_chef_reply(conversation, [], "Що приготувати?")

    assert reply.text == "Ось млинці."
    assert reply.recipes == []
    assert len(ask_model["calls"]) == 2


def test_the_model_gets_the_name_and_the_gender_of_the_user(conversation, ask_model):
    conversation.user.name = "Анна"
    conversation.user.gender = "female"
    ask_model["answers"] = [{"text": "Ок"}]

    build_chef_reply(conversation, [], "Привіт")

    prompt = ask_model["calls"][0]["system_prompt"]
    assert '"user": {"name": "Анна", "gender": "female"}' in prompt
