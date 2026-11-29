import base64

import pytest

from core.ai import images
from core.ai.client import AiNotConfiguredError, AiResponseError
from core.ai.images import build_recipe_photo_prompt, generate_image

PNG = b"\x89PNG\r\n\x1a\n-dish"
JPEG = b"\xff\xd8\xff-dish"


@pytest.fixture(autouse=True)
def ai_settings(settings):
    settings.AI_PROVIDER = "openai"
    settings.AI_API_KEY = "test-key"
    settings.AI_IMAGE_MODEL = ""


@pytest.fixture
def sent(monkeypatch):
    """Records the request and answers with ``sent.answer``."""

    class Sent:
        answer = None
        request = None

    record = Sent()

    def fake_post(url, headers, body):
        record.request = (url, headers, body)
        return record.answer

    monkeypatch.setattr(images, "post_to_provider", fake_post)
    return record


def encode(data):
    return base64.b64encode(data).decode("ascii")


def test_openai_asks_the_image_endpoint_and_returns_the_picture(sent):
    sent.answer = {"data": [{"b64_json": encode(PNG)}]}

    image = generate_image(feature="recipe_photo", prompt="a dish")

    url, headers, body = sent.request
    assert url == images.OPENAI_IMAGES_URL
    assert headers == {"Authorization": "Bearer test-key"}
    assert body["model"] == "gpt-image-1"
    assert body["prompt"] == "a dish"
    assert image.data == PNG
    assert (image.content_type, image.extension) == ("image/png", ".png")


def test_gemini_asks_its_image_model_and_returns_the_picture(settings, sent):
    settings.AI_PROVIDER = "gemini"
    sent.answer = {"predictions": [{"bytesBase64Encoded": encode(JPEG)}]}

    image = generate_image(feature="recipe_photo", prompt="a dish")

    url, headers, body = sent.request
    assert url.endswith("imagen-3.0-generate-002:predict")
    assert headers == {"x-goog-api-key": "test-key"}
    assert body["instances"] == [{"prompt": "a dish"}]
    assert (image.content_type, image.extension) == ("image/jpeg", ".jpg")


def test_a_model_from_settings_replaces_the_default(settings, sent):
    settings.AI_IMAGE_MODEL = "my-image-model"
    sent.answer = {"data": [{"b64_json": encode(PNG)}]}

    generate_image(feature="recipe_photo", prompt="a dish")

    assert sent.request[2]["model"] == "my-image-model"


def test_without_a_provider_key_it_raises_before_any_request(settings, sent):
    settings.AI_API_KEY = ""

    with pytest.raises(AiNotConfiguredError):
        generate_image(feature="recipe_photo", prompt="a dish")

    assert sent.request is None


@pytest.mark.parametrize(
    "answer",
    [
        {},
        {"data": []},
        {"data": [{"b64_json": "not base64!"}]},
        {"data": [{"b64_json": encode(b"just text")}]},
    ],
)
def test_an_answer_that_is_not_a_picture_raises(sent, answer):
    sent.answer = answer

    with pytest.raises(AiResponseError):
        generate_image(feature="recipe_photo", prompt="a dish")


def test_the_prompt_names_the_dish_and_at_most_eight_ingredients():
    names = [f"інгредієнт {number}" for number in range(1, 11)]

    prompt = build_recipe_photo_prompt("Млинці", names)

    assert "Млинці" in prompt
    assert "інгредієнт 8" in prompt
    assert "інгредієнт 9" not in prompt
    assert "{" not in prompt


def test_the_prompt_falls_back_to_the_title_without_ingredients():
    prompt = build_recipe_photo_prompt("Млинці", [])

    assert "Main ingredients: Млинці." in prompt
