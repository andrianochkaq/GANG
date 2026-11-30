import pytest
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient
from rest_framework.throttling import SimpleRateThrottle

from apps.fridges.services import create_fridge
from apps.products.tests.factories import add_member, make_user
from apps.receipts import views
from apps.receipts.models import Receipt
from core.tests.images import build_jpeg, read_exif

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def isolated_environment(settings, tmp_path, monkeypatch):
    settings.MEDIA_ROOT = tmp_path
    settings.CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "LOCATION": "receipt-security-tests",
        },
    }
    cache.clear()
    monkeypatch.setattr(views.parse_receipt, "apply_async", lambda args, queue: None)


@pytest.fixture
def owner():
    return make_user("anna")


@pytest.fixture
def fridge(owner):
    return create_fridge(owner, "Дача")


def client_for(user):
    api_client = APIClient()
    api_client.force_authenticate(user=user)
    return api_client


def upload(api_client, fridge_id, content=None):
    image = SimpleUploadedFile("receipt.jpg", content or build_jpeg())
    url = f"/api/fridges/{fridge_id}/receipts/"
    return api_client.post(url, {"image": image}, format="multipart")


def test_the_stored_photo_has_no_exif(owner, fridge):
    original = build_jpeg()
    assert read_exif(original) != {}

    response = upload(client_for(owner), fridge.pk, original)

    assert response.status_code == 201
    stored = Receipt.objects.get().image.read()
    assert read_exif(stored) == {}
    assert b"PhoneMaker" not in stored


def test_a_user_can_upload_only_so_many_receipts_an_hour(monkeypatch, owner, fridge):
    monkeypatch.setitem(SimpleRateThrottle.THROTTLE_RATES, "receipt_upload", "2/hour")
    api_client = client_for(owner)

    statuses = [upload(api_client, fridge.pk).status_code for _ in range(3)]

    assert statuses == [201, 201, 429]
    assert Receipt.objects.count() == 2


def test_the_limit_is_kept_per_user(monkeypatch, fridge):
    monkeypatch.setitem(SimpleRateThrottle.THROTTLE_RATES, "receipt_upload", "1/hour")
    first = fridge.owner
    second = make_user("petro")
    add_member(fridge, second)

    first_status = upload(client_for(first), fridge.pk).status_code
    second_status = upload(client_for(second), fridge.pk).status_code

    assert (first_status, second_status) == (201, 201)


def test_polling_a_receipt_is_not_limited(monkeypatch, owner, fridge):
    monkeypatch.setitem(SimpleRateThrottle.THROTTLE_RATES, "receipt_upload", "1/hour")
    api_client = client_for(owner)
    receipt_id = upload(api_client, fridge.pk).data["id"]

    statuses = [
        api_client.get(f"/api/fridges/{fridge.pk}/receipts/{receipt_id}/").status_code
        for _ in range(3)
    ]

    assert statuses == [200, 200, 200]
