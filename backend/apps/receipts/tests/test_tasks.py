import pytest

from apps.fridges.services import create_fridge
from apps.products.tests.factories import make_user
from apps.receipts import tasks
from apps.receipts.models import Receipt, ReceiptImageType, ReceiptStatus
from apps.receipts.services.recognition import (
    UNREADABLE_MESSAGE,
    ReceiptUnreadableError,
    RecognitionUnavailableError,
)

pytestmark = pytest.mark.django_db


@pytest.fixture
def receipt(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    settings.AI_API_KEY = ""
    user = make_user("anna")
    fridge = create_fridge(user, "Дача")
    return Receipt.objects.create(
        fridge=fridge,
        uploaded_by=user,
        image="receipts/test.jpg",
        content_type=ReceiptImageType.JPEG,
        size_bytes=10,
    )


def test_parse_receipt_saves_the_result_and_becomes_ready(receipt, monkeypatch):
    monkeypatch.setattr(tasks, "read_receipt_lines", lambda _: {"lines": []})

    tasks.parse_receipt(str(receipt.pk))

    receipt.refresh_from_db()
    assert receipt.status == ReceiptStatus.READY
    assert receipt.result == {"lines": []}
    assert receipt.error_message == ""


def test_parse_receipt_is_marked_processing_while_it_reads(receipt, monkeypatch):
    seen = []

    def read_lines(current):
        seen.append(Receipt.objects.get(pk=current.pk).status)
        return {"lines": []}

    monkeypatch.setattr(tasks, "read_receipt_lines", read_lines)

    tasks.parse_receipt(str(receipt.pk))

    assert seen == [ReceiptStatus.PROCESSING]


def test_parse_receipt_fails_while_recognition_is_not_connected(receipt):
    tasks.parse_receipt(str(receipt.pk))

    receipt.refresh_from_db()
    assert receipt.status == ReceiptStatus.FAILED
    assert receipt.error_message == tasks.RECOGNITION_UNAVAILABLE_MESSAGE
    assert receipt.result is None


def test_parse_receipt_fails_with_the_reason_of_an_unreadable_photo(
    receipt, monkeypatch
):
    def read_lines(_):
        raise ReceiptUnreadableError(UNREADABLE_MESSAGE)

    monkeypatch.setattr(tasks, "read_receipt_lines", read_lines)

    tasks.parse_receipt(str(receipt.pk))

    receipt.refresh_from_db()
    assert receipt.status == ReceiptStatus.FAILED
    assert receipt.error_message == UNREADABLE_MESSAGE
    assert receipt.result is None


def test_parse_receipt_fails_with_a_message_on_any_error(receipt, monkeypatch):
    def read_lines(_):
        raise ValueError("broken")

    monkeypatch.setattr(tasks, "read_receipt_lines", read_lines)

    tasks.parse_receipt(str(receipt.pk))

    receipt.refresh_from_db()
    assert receipt.status == ReceiptStatus.FAILED
    assert receipt.error_message == tasks.RECOGNITION_FAILED_MESSAGE


def test_parse_receipt_skips_a_receipt_that_is_not_new(receipt, monkeypatch):
    def read_lines(_):
        raise RecognitionUnavailableError

    monkeypatch.setattr(tasks, "read_receipt_lines", read_lines)
    receipt.status = ReceiptStatus.READY
    receipt.save()

    tasks.parse_receipt(str(receipt.pk))

    receipt.refresh_from_db()
    assert receipt.status == ReceiptStatus.READY


def test_parse_receipt_ignores_a_missing_receipt():
    tasks.parse_receipt("00000000-0000-0000-0000-000000000000")
