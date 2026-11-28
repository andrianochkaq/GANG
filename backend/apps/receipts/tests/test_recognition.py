import json
from pathlib import Path

import pytest

from apps.fridges.services import create_fridge
from apps.products.tests.factories import make_catalog_product, make_category, make_user
from apps.receipts.models import Receipt, ReceiptImageType
from apps.receipts.services import recognition
from apps.receipts.services.recognition import (
    NO_FOOD_MESSAGE,
    UNREADABLE_MESSAGE,
    UNSUPPORTED_IMAGE_MESSAGE,
    ReceiptUnreadableError,
    RecognitionUnavailableError,
    build_receipt_prompt,
    parse_receipt_response,
    read_receipt_lines,
)
from core.ai.client import AiResponseError, AiUnsupportedImageError

SAMPLES = json.loads(
    (Path(__file__).parent / "fixtures" / "receipt_samples.json").read_text(
        encoding="utf-8"
    )
)
SLUGS = {"dairy", "bakery"}
MIN_RECOGNIZED_SHARE = 0.8


def make_line(**changes):
    line = {
        "name": "Молоко 2,5%",
        "quantity": 0.9,
        "unit": "l",
        "category": "dairy",
        "confidence": 0.95,
    }
    return {**line, **changes}


def parse_one(**changes):
    return parse_receipt_response({"lines": [make_line(**changes), make_line()]}, SLUGS)


def test_a_valid_line_is_cleaned_and_kept():
    lines = parse_receipt_response(
        {"is_receipt": True, "lines": [make_line(name="  Молоко 2,5% ")]}, SLUGS
    )

    assert lines == [
        {
            "name": "Молоко 2,5%",
            "quantity": "0.900",
            "unit": "l",
            "category": "dairy",
            "confidence": 0.95,
        }
    ]


def test_a_quantity_with_a_decimal_comma_is_read():
    lines = parse_one(quantity="1,5")

    assert lines[0]["quantity"] == "1.500"


@pytest.mark.parametrize(
    "changes",
    [
        {"name": ""},
        {"name": "а" * 121},
        {"name": 5},
        {"quantity": 0},
        {"quantity": -1},
        {"quantity": "багато"},
        {"quantity": True},
        {"quantity": None},
        {"quantity": 10**9},
        {"unit": "lb"},
        {"unit": None},
        {"category": "household"},
        {"category": None},
        {"confidence": 1.5},
        {"confidence": -0.1},
        {"confidence": "high"},
        {"confidence": None},
    ],
)
def test_a_line_that_breaks_the_schema_is_dropped(changes):
    lines = parse_one(**changes)

    assert [line["name"] for line in lines] == ["Молоко 2,5%"]
    assert len(lines) == 1


def test_a_line_that_is_not_an_object_is_dropped():
    lines = parse_receipt_response({"lines": ["Молоко", None, make_line()]}, SLUGS)

    assert len(lines) == 1


def test_a_photo_that_is_not_a_receipt_is_unreadable():
    with pytest.raises(ReceiptUnreadableError) as error:
        parse_receipt_response({"is_receipt": False, "lines": []}, SLUGS)

    assert str(error.value) == UNREADABLE_MESSAGE


def test_a_receipt_without_food_says_so():
    with pytest.raises(ReceiptUnreadableError) as error:
        parse_receipt_response({"is_receipt": True, "lines": []}, SLUGS)

    assert str(error.value) == NO_FOOD_MESSAGE


@pytest.mark.parametrize(
    "data",
    [{}, {"lines": "Молоко"}, {"lines": [make_line(unit="lb")]}],
)
def test_an_answer_that_breaks_the_schema_is_an_error(data):
    with pytest.raises(AiResponseError):
        parse_receipt_response(data, SLUGS)


def test_most_food_lines_of_the_sample_receipts_are_recognized():
    slugs = set(SAMPLES["category_slugs"])
    expected_total = 0
    recognized_total = 0
    for receipt in SAMPLES["receipts"]:
        lines = parse_receipt_response(receipt["model_output"], slugs)
        names = {line["name"] for line in lines}
        expected = receipt["expected_food"]
        expected_total += len(expected)
        recognized_total += len(names & set(expected))
        # Whatever is kept is food: nothing outside the expected lines.
        assert names <= set(expected), receipt["id"]

    assert len(SAMPLES["receipts"]) == 10
    assert recognized_total / expected_total >= MIN_RECOGNIZED_SHARE


def test_the_prompt_lists_the_categories():
    prompt = build_receipt_prompt({"dairy": "Молочне", "bakery": "Випічка"})

    assert '  - "dairy": Молочне' in prompt
    assert '  - "bakery": Випічка' in prompt
    assert "[[categories]]" not in prompt


@pytest.fixture
def receipt(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    settings.AI_PROVIDER = "openai"
    settings.AI_API_KEY = "test-key"
    user = make_user("anna")
    fridge = create_fridge(user, "Дача")
    (tmp_path / "receipts").mkdir()
    (tmp_path / "receipts" / "test.jpg").write_bytes(b"\xff\xd8\xff-photo")
    return Receipt.objects.create(
        fridge=fridge,
        uploaded_by=user,
        image="receipts/test.jpg",
        content_type=ReceiptImageType.JPEG,
        size_bytes=10,
    )


@pytest.mark.django_db
def test_read_receipt_lines_asks_the_model_and_matches_the_catalog(
    receipt, monkeypatch
):
    category = make_category()
    product = make_catalog_product(category, name="Молоко 2,5%")
    asked = {}

    def generate(**arguments):
        asked.update(arguments)
        return {
            "is_receipt": True,
            "lines": [make_line(), make_line(name="Манго", category="dairy")],
        }

    monkeypatch.setattr(recognition, "generate_json_from_image", generate)

    result = read_receipt_lines(receipt)

    assert asked["feature"] == "receipt"
    assert asked["image_bytes"] == b"\xff\xd8\xff-photo"
    assert asked["content_type"] == "image/jpeg"
    assert asked["user_id"] == receipt.uploaded_by_id
    assert '"dairy"' in asked["prompt"]
    assert [line["name"] for line in result["lines"]] == ["Молоко 2,5%", "Манго"]
    assert result["lines"][0]["catalog_product"] == str(product.pk)
    assert result["lines"][1]["catalog_product"] is None


@pytest.mark.django_db
def test_read_receipt_lines_is_unavailable_without_a_key(receipt, settings):
    settings.AI_API_KEY = ""

    with pytest.raises(RecognitionUnavailableError):
        read_receipt_lines(receipt)


@pytest.mark.django_db
def test_read_receipt_lines_explains_an_unsupported_image(receipt, monkeypatch):
    def generate(**arguments):
        raise AiUnsupportedImageError

    monkeypatch.setattr(recognition, "generate_json_from_image", generate)

    with pytest.raises(ReceiptUnreadableError) as error:
        read_receipt_lines(receipt)

    assert str(error.value) == UNSUPPORTED_IMAGE_MESSAGE
