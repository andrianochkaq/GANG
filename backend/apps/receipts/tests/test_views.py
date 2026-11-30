import uuid

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from apps.fridges.models import MembershipStatus
from apps.fridges.services import create_fridge
from apps.products.tests.factories import add_member, make_user
from apps.receipts import views
from apps.receipts.models import Receipt, ReceiptImageType, ReceiptStatus
from apps.receipts.services.upload import MAX_RECEIPT_BYTES
from core.tests.images import build_jpeg

pytestmark = pytest.mark.django_db

JPEG_BYTES = build_jpeg()


def list_url(fridge_id):
    return f"/api/fridges/{fridge_id}/receipts/"


def detail_url(fridge_id, receipt_id):
    return f"{list_url(fridge_id)}{receipt_id}/"


def client_for(user):
    api_client = APIClient()
    api_client.force_authenticate(user=user)
    return api_client


def upload(api_client, fridge_id, content=JPEG_BYTES, name="receipt.jpg"):
    image = SimpleUploadedFile(name, content, content_type="image/jpeg")
    return api_client.post(list_url(fridge_id), {"image": image}, format="multipart")


@pytest.fixture(autouse=True)
def media_folder(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path


@pytest.fixture
def started_jobs(monkeypatch):
    jobs = []
    monkeypatch.setattr(
        views.parse_receipt,
        "apply_async",
        lambda args, queue: jobs.append((args, queue)),
    )
    return jobs


@pytest.fixture
def owner():
    return make_user("anna")


@pytest.fixture
def fridge(owner):
    return create_fridge(owner, "Дача")


def test_upload_returns_the_receipt_id_and_starts_the_job(
    owner, fridge, started_jobs, django_capture_on_commit_callbacks
):
    with django_capture_on_commit_callbacks(execute=True):
        response = upload(client_for(owner), fridge.pk)

    assert response.status_code == 201
    receipt = Receipt.objects.get()
    assert response.data["id"] == str(receipt.pk)
    assert response.data["status"] == ReceiptStatus.UPLOADED
    assert response.data["result"] is None
    assert receipt.fridge == fridge
    assert receipt.uploaded_by == owner
    assert started_jobs == [([str(receipt.pk)], "ai")]


def test_upload_by_another_active_member_is_allowed(
    fridge, started_jobs, django_capture_on_commit_callbacks
):
    member = make_user("petro")
    add_member(fridge, member)

    with django_capture_on_commit_callbacks(execute=True):
        response = upload(client_for(member), fridge.pk)

    assert response.status_code == 201


def test_upload_of_a_file_over_10_mb_is_rejected(owner, fridge, started_jobs):
    content = JPEG_BYTES + b"0" * MAX_RECEIPT_BYTES

    response = upload(client_for(owner), fridge.pk, content=content)

    assert response.status_code == 413
    assert response.data["code"] == "receipt_too_large"
    assert "10 МБ" in response.data["detail"]
    assert not Receipt.objects.exists()
    assert started_jobs == []


@pytest.mark.parametrize(
    "content",
    [b"GIF89a" + b"0" * 20, b"%PDF-1.7 text", b"plain text file"],
)
def test_upload_of_another_type_is_rejected(owner, fridge, started_jobs, content):
    response = upload(client_for(owner), fridge.pk, content=content, name="a.jpg")

    assert response.status_code == 415
    assert response.data["code"] == "receipt_unsupported_type"
    assert "JPEG, PNG або HEIC" in response.data["detail"]
    assert not Receipt.objects.exists()
    assert started_jobs == []


def test_upload_without_a_file_is_a_validation_error(owner, fridge, started_jobs):
    response = client_for(owner).post(list_url(fridge.pk), {}, format="multipart")

    assert response.status_code == 400
    assert started_jobs == []


def test_upload_needs_a_login(fridge):
    response = APIClient().post(list_url(fridge.pk), {}, format="multipart")

    assert response.status_code == 401


@pytest.mark.parametrize("status", [MembershipStatus.PENDING, None])
def test_upload_to_a_fridge_of_others_is_not_found(fridge, started_jobs, status):
    stranger = make_user("olha")
    if status is not None:
        add_member(fridge, stranger, status=status)

    response = upload(client_for(stranger), fridge.pk)

    assert response.status_code == 404
    assert not Receipt.objects.exists()


def test_status_can_be_polled_until_it_is_ready(owner, fridge):
    receipt = Receipt.objects.create(
        fridge=fridge,
        uploaded_by=owner,
        image="receipts/test.jpg",
        content_type=ReceiptImageType.JPEG,
        size_bytes=10,
    )
    api_client = client_for(owner)

    first = api_client.get(detail_url(fridge.pk, receipt.pk))
    receipt.status = ReceiptStatus.READY
    receipt.result = {"lines": []}
    receipt.save()
    second = api_client.get(detail_url(fridge.pk, receipt.pk))

    assert first.status_code == 200
    assert first.data["status"] == ReceiptStatus.UPLOADED
    assert second.data["status"] == ReceiptStatus.READY
    assert second.data["result"] == {"lines": []}
    assert second.data["error_message"] == ""


def test_a_failed_receipt_shows_why(owner, fridge):
    receipt = Receipt.objects.create(
        fridge=fridge,
        image="receipts/test.jpg",
        content_type=ReceiptImageType.JPEG,
        size_bytes=10,
        status=ReceiptStatus.FAILED,
        error_message="Не вдалося розпізнати чек. Спробуйте ще раз.",
    )

    response = client_for(owner).get(detail_url(fridge.pk, receipt.pk))

    assert response.data["status"] == ReceiptStatus.FAILED
    assert response.data["error_message"].startswith("Не вдалося")


def test_a_receipt_of_another_fridge_is_not_found(owner, fridge):
    other_fridge = create_fridge(make_user("petro"), "Квартира")
    receipt = Receipt.objects.create(
        fridge=other_fridge,
        image="receipts/test.jpg",
        content_type=ReceiptImageType.JPEG,
        size_bytes=10,
    )

    response = client_for(owner).get(detail_url(fridge.pk, receipt.pk))

    assert response.status_code == 404


def test_an_unknown_receipt_is_not_found(owner, fridge):
    response = client_for(owner).get(detail_url(fridge.pk, uuid.uuid4()))

    assert response.status_code == 404


def test_polling_by_a_stranger_is_not_found(owner, fridge):
    receipt = Receipt.objects.create(
        fridge=fridge,
        image="receipts/test.jpg",
        content_type=ReceiptImageType.JPEG,
        size_bytes=10,
    )

    response = client_for(make_user("olha")).get(detail_url(fridge.pk, receipt.pk))

    assert response.status_code == 404
