import pytest

from apps.chef.models import ChefConversation
from apps.fridges.services import create_fridge
from apps.products.tests.factories import make_user
from apps.recipes import tasks
from apps.recipes.models import (
    Recipe,
    RecipePhotoRequest,
    RecipePhotoStatus,
    RecipeSource,
)
from apps.recipes.services import (
    RecipeHasPhotoError,
    create_recipe,
    request_recipe_photo,
    update_recipe,
)
from apps.recipes.tests.test_chef_recipes import (
    build_card,
    client_for,
    make_message,
)
from core.ai.client import AiRequestError
from core.ai.images import GeneratedImage

pytestmark = pytest.mark.django_db

FROM_CHEF_URL = "/api/recipes/from-chef/"
PNG = b"\x89PNG\r\n\x1a\n-dish"


@pytest.fixture(autouse=True)
def photo_settings(settings, tmp_path):
    settings.AI_PROVIDER = "openai"
    settings.AI_API_KEY = "test-key"
    settings.AI_RECIPE_PHOTOS_PER_DAY = 2
    settings.MEDIA_ROOT = tmp_path


@pytest.fixture
def queued(monkeypatch):
    """The ids that were sent to the background task."""
    calls = []
    monkeypatch.setattr(
        tasks.generate_recipe_photo, "delay", lambda recipe_id: calls.append(recipe_id)
    )
    return calls


@pytest.fixture
def owner():
    return make_user("anna")


@pytest.fixture
def message(owner):
    conversation = ChefConversation.objects.create(
        user=owner, fridge=create_fridge(owner, "Дача")
    )
    return make_message(conversation, [build_card(), build_card(title="Омлет")])


def make_recipe(user, **fields):
    fields.setdefault("title", "Борщ")
    return create_recipe(user, ingredients=[{"name": "буряк"}], **fields)


def save_from_chef(owner, message, recipe_index=0):
    return client_for(owner).post(
        FROM_CHEF_URL, {"message": str(message.pk), "recipe_index": recipe_index}
    )


# --- saving a Chef recipe ---


def test_a_saved_chef_recipe_waits_for_a_photo_and_starts_the_task(
    owner, message, queued, django_capture_on_commit_callbacks
):
    with django_capture_on_commit_callbacks(execute=True):
        response = save_from_chef(owner, message)

    assert response.status_code == 201
    assert response.data["photo_status"] == "pending"
    assert response.data["photo_url"] == ""
    assert response.data["photo_message"] == ""
    assert queued == [response.data["id"]]


def test_saving_the_same_recipe_twice_asks_for_one_photo(
    owner, message, queued, django_capture_on_commit_callbacks
):
    with django_capture_on_commit_callbacks(execute=True):
        first = save_from_chef(owner, message)
        second = save_from_chef(owner, message)

    assert second.status_code == 200
    assert second.data["id"] == first.data["id"]
    assert queued == [first.data["id"]]
    assert RecipePhotoRequest.objects.count() == 1


def test_a_recipe_over_the_daily_limit_is_saved_without_a_photo_and_says_why(
    owner, message, queued, django_capture_on_commit_callbacks
):
    with django_capture_on_commit_callbacks(execute=True):
        save_from_chef(owner, message, 0)
        save_from_chef(owner, message, 1)
        third = save_from_chef(owner, make_message_again(owner, message))

    assert third.status_code == 201
    assert third.data["photo_status"] == "limit_reached"
    assert "ліміт" in third.data["photo_message"]
    assert len(queued) == 2
    assert Recipe.objects.filter(user=owner).count() == 3


def make_message_again(owner, message):
    return make_message(message.conversation, [build_card(title="Сирники")])


def test_without_an_ai_provider_the_recipe_is_saved_with_no_photo_status(
    settings, owner, message, queued, django_capture_on_commit_callbacks
):
    settings.AI_API_KEY = ""

    with django_capture_on_commit_callbacks(execute=True):
        response = save_from_chef(owner, message)

    assert response.status_code == 201
    assert response.data["photo_status"] == ""
    assert queued == []


# --- the Generate photo action ---


def test_generate_photo_starts_the_task_for_an_own_recipe(
    owner, queued, django_capture_on_commit_callbacks
):
    recipe = make_recipe(owner)

    with django_capture_on_commit_callbacks(execute=True):
        response = client_for(owner).post(f"/api/recipes/{recipe.pk}/generate-photo/")

    assert response.status_code == 202
    assert response.data["photo_status"] == "pending"
    assert queued == [str(recipe.pk)]


def test_asking_again_while_the_photo_is_made_does_not_start_a_second_task(
    owner, queued, django_capture_on_commit_callbacks
):
    recipe = make_recipe(owner)
    api_client = client_for(owner)

    with django_capture_on_commit_callbacks(execute=True):
        api_client.post(f"/api/recipes/{recipe.pk}/generate-photo/")
        second = api_client.post(f"/api/recipes/{recipe.pk}/generate-photo/")

    assert second.status_code == 202
    assert len(queued) == 1


def test_generate_photo_refuses_a_recipe_that_has_a_photo(owner, queued):
    recipe = make_recipe(owner, photo_url="https://example.com/borshch.jpg")

    response = client_for(owner).post(f"/api/recipes/{recipe.pk}/generate-photo/")

    assert response.status_code == 400
    assert response.data["code"] == "recipe_has_photo"


def test_generate_photo_over_the_limit_is_429_with_a_message(owner, queued):
    for _ in range(2):
        request_recipe_photo(make_recipe(owner))
    recipe = make_recipe(owner, title="Окрошка")

    response = client_for(owner).post(f"/api/recipes/{recipe.pk}/generate-photo/")

    assert response.status_code == 429
    assert response.data["code"] == "photo_limit_reached"
    recipe.refresh_from_db()
    assert recipe.photo_status == RecipePhotoStatus.LIMIT_REACHED


def test_generate_photo_without_a_provider_is_503(settings, owner, queued):
    settings.AI_API_KEY = ""
    recipe = make_recipe(owner)

    response = client_for(owner).post(f"/api/recipes/{recipe.pk}/generate-photo/")

    assert response.status_code == 503
    assert response.data["code"] == "photo_unavailable"


def test_generate_photo_of_somebody_elses_recipe_is_404(owner, queued):
    recipe = make_recipe(make_user("petro"))

    response = client_for(owner).post(f"/api/recipes/{recipe.pk}/generate-photo/")

    assert response.status_code == 404
    assert queued == []


def test_the_limit_counts_each_user_separately_and_per_ask(owner, queued):
    other = make_user("petro")
    for _ in range(2):
        request_recipe_photo(make_recipe(owner))

    assert request_recipe_photo(make_recipe(other)) == RecipePhotoStatus.PENDING
    assert request_recipe_photo(make_recipe(owner)) == "limit_reached"


def test_a_failed_photo_can_be_asked_for_again_and_counts_again(owner, queued):
    recipe = make_recipe(owner)
    request_recipe_photo(recipe)
    Recipe.objects.filter(pk=recipe.pk).update(photo_status="failed")

    assert request_recipe_photo(recipe) == RecipePhotoStatus.PENDING
    assert RecipePhotoRequest.objects.filter(user=owner).count() == 2


def test_a_deleted_recipe_still_counts_for_the_limit(owner, queued):
    first = make_recipe(owner)
    request_recipe_photo(first)
    request_recipe_photo(make_recipe(owner, title="Суп"))
    first.delete()

    third = make_recipe(owner, title="Салат")
    assert request_recipe_photo(third) == "limit_reached"


def test_a_recipe_with_a_photo_cannot_be_asked_for_another(owner, queued):
    recipe = make_recipe(owner, photo_url="https://example.com/borshch.jpg")

    with pytest.raises(RecipeHasPhotoError):
        request_recipe_photo(recipe)


# --- the task ---


@pytest.fixture
def pending_recipe(owner, queued):
    recipe = make_recipe(owner)
    request_recipe_photo(recipe)
    return recipe


def test_the_task_keeps_the_picture_and_marks_it_as_ai_generated(
    pending_recipe, monkeypatch, settings
):
    prompts = []

    def fake_generate(*, feature, prompt, user_id):
        prompts.append((feature, prompt, user_id))
        return GeneratedImage(PNG, "image/png", ".png")

    monkeypatch.setattr(tasks, "generate_image", fake_generate)

    tasks.generate_recipe_photo(str(pending_recipe.pk))

    pending_recipe.refresh_from_db()
    assert pending_recipe.photo_status == RecipePhotoStatus.READY
    assert pending_recipe.photo_is_ai_generated is True
    assert pending_recipe.photo_url.endswith(f"recipes/{pending_recipe.pk}.png")
    stored = settings.MEDIA_ROOT / "recipes" / f"{pending_recipe.pk}.png"
    assert stored.read_bytes() == PNG
    feature, prompt, user_id = prompts[0]
    assert feature == "recipe_photo"
    assert "Борщ" in prompt and "буряк" in prompt
    assert user_id == pending_recipe.user_id


def test_a_failing_model_leaves_the_recipe_without_a_photo(
    pending_recipe, monkeypatch
):
    def fail(**_):
        raise AiRequestError("HTTP 500")

    monkeypatch.setattr(tasks, "generate_image", fail)

    tasks.generate_recipe_photo(str(pending_recipe.pk))

    pending_recipe.refresh_from_db()
    assert pending_recipe.photo_status == RecipePhotoStatus.FAILED
    assert pending_recipe.photo_url == ""
    assert pending_recipe.photo_is_ai_generated is False


def test_the_task_does_not_make_a_second_photo(pending_recipe, monkeypatch):
    calls = []

    def fake_generate(**_):
        calls.append(1)
        return GeneratedImage(PNG, "image/png", ".png")

    monkeypatch.setattr(tasks, "generate_image", fake_generate)

    tasks.generate_recipe_photo(str(pending_recipe.pk))
    tasks.generate_recipe_photo(str(pending_recipe.pk))

    assert len(calls) == 1


def test_the_task_ignores_a_deleted_recipe_and_one_that_got_its_own_photo(
    owner, pending_recipe, monkeypatch
):
    def fail(**_):
        raise AssertionError("the model must not be asked")

    monkeypatch.setattr(tasks, "generate_image", fail)
    Recipe.objects.filter(pk=pending_recipe.pk).update(photo_url="https://x.org/a.jpg")

    tasks.generate_recipe_photo(str(pending_recipe.pk))
    tasks.generate_recipe_photo("00000000-0000-0000-0000-000000000000")

    pending_recipe.refresh_from_db()
    assert pending_recipe.photo_is_ai_generated is False


def test_a_photo_added_by_hand_while_the_task_runs_wins(
    owner, pending_recipe, monkeypatch, settings
):
    def fake_generate(**_):
        Recipe.objects.filter(pk=pending_recipe.pk).update(
            photo_url="https://x.org/mine.jpg", photo_status=""
        )
        return GeneratedImage(PNG, "image/png", ".png")

    monkeypatch.setattr(tasks, "generate_image", fake_generate)

    tasks.generate_recipe_photo(str(pending_recipe.pk))

    pending_recipe.refresh_from_db()
    assert pending_recipe.photo_url == "https://x.org/mine.jpg"
    assert pending_recipe.photo_is_ai_generated is False
    assert not (settings.MEDIA_ROOT / "recipes" / f"{pending_recipe.pk}.png").exists()


# --- changing the photo by hand ---


def test_a_photo_the_person_gives_replaces_a_generated_one(owner):
    recipe = make_recipe(
        owner,
        photo_url="https://example.com/ai.png",
        photo_is_ai_generated=True,
        photo_status=RecipePhotoStatus.READY,
    )

    update_recipe(recipe, photo_url="https://example.com/mine.jpg")

    recipe.refresh_from_db()
    assert recipe.photo_is_ai_generated is False
    assert recipe.photo_status == ""


def test_sending_the_same_generated_photo_back_keeps_the_label(owner):
    recipe = make_recipe(
        owner,
        photo_url="https://example.com/ai.png",
        photo_is_ai_generated=True,
        photo_status=RecipePhotoStatus.READY,
    )

    update_recipe(recipe, photo_url="https://example.com/ai.png", title="Борщ 2")

    recipe.refresh_from_db()
    assert recipe.photo_is_ai_generated is True


def test_the_list_and_detail_show_the_ai_label_and_status(owner):
    recipe = make_recipe(
        owner,
        photo_url="https://example.com/ai.png",
        photo_is_ai_generated=True,
        photo_status=RecipePhotoStatus.READY,
        source=RecipeSource.CHEF,
    )
    api_client = client_for(owner)

    detail = api_client.get(f"/api/recipes/{recipe.pk}/")
    listing = api_client.get("/api/recipes/")

    for data in (detail.data, listing.data["results"][0]):
        assert data["photo_is_ai_generated"] is True
        assert data["photo_status"] == "ready"
        assert data["photo_message"] == ""
