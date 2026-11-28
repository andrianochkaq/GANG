"""The Chef's answer: ask the model, check what it sent.

``build_chef_reply`` sends the model a system prompt (``core/ai/prompts/
chef.md`` plus the context of ``services/context.py`` as JSON) and the last
messages of the conversation. The model must answer with a JSON object of
the shape described in ``schemas.py``.

An answer that does not have that shape is asked for once more. When it is
still wrong but has a usable ``text``, the text is used and the recipes
are dropped (plain text). When there is nothing to use, or the AI is not
available at all, ``ChefUnavailableError`` is raised.
"""

import json
from dataclasses import dataclass

from core.ai.client import (
    AiError,
    AiNotConfiguredError,
    AiResponseError,
    generate_json_from_messages,
    load_prompt,
)

from ..schemas import read_recipes
from .context import build_chef_context

PROMPT_NAME = "chef"
FEATURE_NAME = "chef"
MAX_ATTEMPTS = 2
MAX_REPLY_TEXT_LENGTH = 4000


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
    system_prompt = _build_system_prompt(conversation)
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
    recipes = read_recipes(data.get("recipes", []))
    if text is None or recipes is None:
        return None
    return ChefReply(text=text, recipes=recipes)


def read_reply_text(data):
    """Return the ``text`` of ``data`` when it is a usable string, else ``None``."""
    text = data.get("text")
    if not isinstance(text, str):
        return None
    text = text.strip()
    if not text or len(text) > MAX_REPLY_TEXT_LENGTH:
        return None
    return text


def _build_system_prompt(conversation):
    context = json.dumps(build_chef_context(conversation), ensure_ascii=False)
    return f"{load_prompt(PROMPT_NAME)}\nДані (JSON):\n{context}\n"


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
