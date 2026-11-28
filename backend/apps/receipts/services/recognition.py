"""Read the lines of a receipt photo.

The photo goes to the vision model (``core/ai/client.py``) with the prompt
``core/ai/prompts/receipt.md``. The model answers with JSON. Every line of
that answer is checked here, so nothing the model invents reaches the
database unchecked:

- a line with a missing or wrong field is dropped;
- a line whose category is not one of ours is dropped (it is not food);
- the lines that stay are matched to the catalog (``matching.py``).

An unreadable photo raises ``ReceiptUnreadableError``; its message is the
reason shown to the person.
"""

from decimal import Decimal, InvalidOperation

from apps.products.models import Category, ProductUnit
from apps.receipts.services.matching import match_catalog_product
from core.ai.client import (
    AiNotConfiguredError,
    AiResponseError,
    AiUnsupportedImageError,
    generate_json_from_image,
    is_ai_configured,
    load_prompt,
)

RECEIPT_FEATURE = "receipt"
RECEIPT_PROMPT = "receipt"
CATEGORIES_PLACEHOLDER = "[[categories]]"

MAX_NAME_LENGTH = 120
MAX_QUANTITY = Decimal(100000)
QUANTITY_STEP = Decimal("0.001")

UNREADABLE_MESSAGE = (
    "Не вдалося прочитати чек. Сфотографуйте його ще раз при гарному світлі."
)
NO_FOOD_MESSAGE = "У чеку не знайдено продуктів."
UNSUPPORTED_IMAGE_MESSAGE = "Цей формат фото не підтримується. Завантажте JPEG або PNG."


class RecognitionUnavailableError(Exception):
    """Receipt recognition is not set up (no AI provider or key)."""


class ReceiptUnreadableError(Exception):
    """The photo cannot be read; the message says why, in Ukrainian."""


def read_receipt_lines(receipt):
    """Return the parsed result of a receipt (a JSON-ready dict)."""
    if not is_ai_configured():
        raise RecognitionUnavailableError
    categories = dict(Category.objects.values_list("slug", "name"))
    with receipt.image.open("rb") as image_file:
        image_bytes = image_file.read()
    try:
        data = generate_json_from_image(
            feature=RECEIPT_FEATURE,
            prompt=build_receipt_prompt(categories),
            image_bytes=image_bytes,
            content_type=receipt.content_type,
            user_id=receipt.uploaded_by_id,
        )
    except AiNotConfiguredError as error:
        raise RecognitionUnavailableError from error
    except AiUnsupportedImageError as error:
        raise ReceiptUnreadableError(UNSUPPORTED_IMAGE_MESSAGE) from error
    lines = parse_receipt_response(data, set(categories))
    for line in lines:
        product = match_catalog_product(line["name"], line["category"])
        line["catalog_product"] = str(product.pk) if product else None
    return {"lines": lines}


def build_receipt_prompt(categories):
    """Return the receipt prompt with the category identifiers filled in."""
    listing = "\n".join(f'  - "{slug}": {name}' for slug, name in categories.items())
    return load_prompt(RECEIPT_PROMPT).replace(CATEGORIES_PLACEHOLDER, listing)


def parse_receipt_response(data, category_slugs):
    """Check the model's answer and return its valid food lines.

    Raises ``ReceiptUnreadableError`` when the model says the photo is not
    a readable receipt or found no food, and ``AiResponseError`` when the
    answer does not follow the schema.
    """
    if data.get("is_receipt") is False:
        raise ReceiptUnreadableError(UNREADABLE_MESSAGE)
    raw_lines = data.get("lines")
    if not isinstance(raw_lines, list):
        raise AiResponseError("The answer has no list of lines.")
    if not raw_lines:
        raise ReceiptUnreadableError(NO_FOOD_MESSAGE)
    lines = [_check_line(raw_line, category_slugs) for raw_line in raw_lines]
    lines = [line for line in lines if line is not None]
    if not lines:
        raise AiResponseError("No line of the answer follows the schema.")
    return lines


def _check_line(raw_line, category_slugs):
    """Return a clean line, or ``None`` when it does not follow the schema."""
    if not isinstance(raw_line, dict):
        return None
    name = raw_line.get("name")
    if not isinstance(name, str) or not 0 < len(name.strip()) <= MAX_NAME_LENGTH:
        return None
    quantity = _read_quantity(raw_line.get("quantity"))
    confidence = raw_line.get("confidence")
    if (
        quantity is None
        or raw_line.get("unit") not in ProductUnit.values
        or raw_line.get("category") not in category_slugs
        or not _is_number(confidence)
        or not 0 <= confidence <= 1
    ):
        return None
    return {
        "name": name.strip(),
        "quantity": format(quantity, "f"),
        "unit": raw_line["unit"],
        "category": raw_line["category"],
        "confidence": float(confidence),
    }


def _is_number(value):
    return isinstance(value, int | float) and not isinstance(value, bool)


def _read_quantity(value):
    """Return a positive ``Decimal`` with three places, or ``None``."""
    if isinstance(value, str) or _is_number(value):
        try:
            quantity = Decimal(str(value).replace(",", ".").strip())
        except InvalidOperation:
            return None
        if quantity.is_finite() and 0 < quantity <= MAX_QUANTITY:
            quantity = quantity.quantize(QUANTITY_STEP)
            return quantity if quantity > 0 else None
    return None
