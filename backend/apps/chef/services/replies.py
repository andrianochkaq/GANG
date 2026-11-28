"""The Chef's answer: ask the model, check what it sent.

``build_chef_reply`` sends the model a system prompt (``core/ai/prompts/
chef.md`` plus the fridge's food as JSON) and the last messages of the
conversation. The model must answer with a JSON object

    {"text": "...", "recipes": [{"title": "...", "minutes": 15,
      "ingredients": [{"name": "...", "quantity": 3, "unit": "шт"}],
      "steps": ["..."]}]}

An answer that does not have that shape is asked for once more. When it is
still wrong but has a usable ``text``, the text is used and the recipes
are dropped (plain text). When there is nothing to use, or the AI is not
available at all, ``ChefUnavailableError`` is raised.
"""

import json
from dataclasses import dataclass

from apps.products.models import FridgeItem
from apps.products.services.use_first import list_use_first_items
from core.ai.client import (
    AiError,
    AiNotConfiguredError,
    AiResponseError,
    generate_json_from_messages,
    load_prompt,
)

PROMPT_NAME = "chef"
FEATURE_NAME = "chef"
MAX_ATTEMPTS = 2
MAX_CONTEXT_ITEMS = 100
MAX_USE_FIRST_ITEMS = 10
MAX_REPLY_TEXT_LENGTH = 4000
MAX_RECIPES = 3
MAX_INGREDIENTS = 40
MAX_STEPS = 30
MAX_TITLE_LENGTH = 120
MAX_LINE_LENGTH = 500


class ChefUnavailableError(Exception):
    """The Chef cannot answer now: the AI is off, down or sent nothing usable."""


@dataclass(frozen=True)
class ChefReply:
    text: str
    recipes: list


def build_chef_reply(conversation, history, text):
    """Return the ``ChefReply`` to ``text``, said in ``conversation``.

    ``history`` is the messages before ``text``, oldest first.
    """
    system_prompt = _build_system_prompt(conversation.fridge)
    messages = _build_model_messages(history, text)
    last_text = None
    for _attempt in range(MAX_ATTEMPTS):
        try:
            data = generate_json_from_messages(
                feature=FEATURE_NAME,
                system_prompt=system_prompt,
                messages=messages,
                user_id=conversation.user_id,
            )
        except AiResponseError:
            continue
        except AiNotConfiguredError as error:
            raise ChefUnavailableError("The AI is not configured.") from error
        except AiError as error:
            raise ChefUnavailableError("The AI did not answer.") from error
        reply = read_chef_reply(data)
        if reply is not None:
            return reply
        last_text = read_reply_text(data) or last_text
    if last_text is not None:
        return ChefReply(text=last_text, recipes=[])
    raise ChefUnavailableError("The AI sent no usable answer.")


def read_chef_reply(data):
    """Return a ``ChefReply`` when ``data`` has the whole shape, else ``None``."""
    text = read_reply_text(data)
    recipes = data.get("recipes", [])
    if text is None or not isinstance(recipes, list) or len(recipes) > MAX_RECIPES:
        return None
    clean_recipes = [_read_recipe(recipe) for recipe in recipes]
    if any(recipe is None for recipe in clean_recipes):
        return None
    return ChefReply(text=text, recipes=clean_recipes)


def read_reply_text(data):
    """Return the ``text`` of ``data`` when it is a usable string, else ``None``."""
    text = data.get("text")
    if not isinstance(text, str):
        return None
    text = text.strip()
    if not text or len(text) > MAX_REPLY_TEXT_LENGTH:
        return None
    return text


def _build_system_prompt(fridge):
    context = json.dumps(_build_fridge_context(fridge), ensure_ascii=False)
    return f"{load_prompt(PROMPT_NAME)}\nДані холодильника (JSON):\n{context}\n"


def _build_fridge_context(fridge):
    items = FridgeItem.objects.filter(fridge=fridge)
    use_first = list(list_use_first_items(items))[:MAX_USE_FIRST_ITEMS]
    return {
        "fridge_items": [
            _describe_item(item)
            for item in items.order_by("name", "id")[:MAX_CONTEXT_ITEMS]
        ],
        "use_first": [item.name for item in use_first],
    }


def _describe_item(item):
    return {
        "name": item.name,
        "quantity": f"{item.quantity.normalize():f}",
        "unit": item.unit,
        "expires_at": item.expires_at.isoformat() if item.expires_at else None,
    }


def _build_model_messages(history, text):
    """The history as model messages, then the new one.

    The greeting (and any other leading Chef message) is left out: some
    providers want a chat to start with the user.
    """
    messages = [{"role": message.role, "content": message.text} for message in history]
    while messages and messages[0]["role"] != "user":
        messages.pop(0)
    messages.append({"role": "user", "content": text})
    return messages


def _read_recipe(recipe):
    if not isinstance(recipe, dict):
        return None
    title = _read_line(recipe.get("title"), MAX_TITLE_LENGTH)
    ingredients = _read_list(recipe.get("ingredients"), MAX_INGREDIENTS)
    steps = _read_list(recipe.get("steps"), MAX_STEPS)
    minutes = recipe.get("minutes")
    if title is None or ingredients is None or steps is None:
        return None
    if minutes is not None and not _is_whole_number(minutes):
        return None
    clean_ingredients = [_read_ingredient(entry) for entry in ingredients]
    clean_steps = [_read_line(step, MAX_LINE_LENGTH) for step in steps]
    if None in clean_ingredients or None in clean_steps:
        return None
    return {
        "title": title,
        "minutes": minutes,
        "ingredients": clean_ingredients,
        "steps": clean_steps,
    }


def _read_ingredient(entry):
    if not isinstance(entry, dict):
        return None
    name = _read_line(entry.get("name"), MAX_TITLE_LENGTH)
    quantity = entry.get("quantity")
    unit = entry.get("unit")
    if name is None:
        return None
    if quantity is not None and not _is_number(quantity):
        return None
    if unit is not None and _read_line(unit, MAX_TITLE_LENGTH) is None:
        return None
    return {"name": name, "quantity": quantity, "unit": unit}


def _read_line(value, max_length):
    if not isinstance(value, str):
        return None
    value = value.strip()
    return value if value and len(value) <= max_length else None


def _read_list(value, max_length):
    if not isinstance(value, list) or len(value) > max_length:
        return None
    return value


def _is_number(value):
    return isinstance(value, int | float) and not isinstance(value, bool)


def _is_whole_number(value):
    return isinstance(value, int) and not isinstance(value, bool) and value > 0
