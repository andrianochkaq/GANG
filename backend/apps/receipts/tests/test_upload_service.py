import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from apps.fridges.services import create_fridge
from apps.products.tests.factories import make_user
from apps.receipts.models import Receipt, ReceiptImageType, ReceiptStatus
from apps.receipts.services.upload import (
    MAX_RECEIPT_BYTES,
    ReceiptTooLargeError,
    UnsupportedReceiptTypeError,
    create_receipt,
    detect_image_type,
    validate_receipt_image,
)
from core.tests.images import build_png, read_exif

JPEG_BYTES = b"\xff\xd8\xff\xe0" + b"0" * 20
PNG_BYTES = b"\x89PNG\r\n\x1a\n" + b"0" * 20
HEIC_BYTES = b"\x00\x00\x00\x18ftypheic" + b"0" * 20


def make_upload(content, name="receipt.jpg"):
    return SimpleUploadedFile(name, content)


@pytest.mark.parametrize(
    ("content", "expected"),
    [
        (JPEG_BYTES, ReceiptImageType.JPEG),
        (PNG_BYTES, ReceiptImageType.PNG),
        (HEIC_BYTES, ReceiptImageType.HEIC),
        (b"\x00\x00\x00\x18ftypmif1" + b"0", ReceiptImageType.HEIC),
        (b"GIF89a" + b"0" * 20, None),
        (b"%PDF-1.7" + b"0" * 20, None),
        (b"\x00\x00\x00\x18ftypmp42" + b"0", None),
        (b"", None),
    ],
)
def test_detect_image_type_reads_the_first_bytes(content, expected):
    assert detect_image_type(content[:12]) == expected


def test_validate_accepts_a_file_of_exactly_the_limit():
    content = JPEG_BYTES + b"0" * (MAX_RECEIPT_BYTES - len(JPEG_BYTES))
    uploaded_file = make_upload(content)

    assert validate_receipt_image(uploaded_file) == ReceiptImageType.JPEG
    assert uploaded_file.read(2) == b"\xff\xd8"


def test_validate_rejects_a_file_over_the_limit():
    content = JPEG_BYTES + b"0" * (MAX_RECEIPT_BYTES - len(JPEG_BYTES) + 1)

    with pytest.raises(ReceiptTooLargeError):
        validate_receipt_image(make_upload(content))


def test_validate_ignores_the_file_name():
    with pytest.raises(UnsupportedReceiptTypeError):
        validate_receipt_image(make_upload(b"%PDF-1.7 text", name="receipt.jpg"))


@pytest.mark.django_db
def test_create_receipt_saves_the_photo_for_the_fridge(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    user = make_user("anna")
    fridge = create_fridge(user, "Дача")

    receipt = create_receipt(fridge, user, make_upload(build_png(), name="Чек.PNG"))

    receipt.refresh_from_db()
    assert receipt.fridge == fridge
    assert receipt.uploaded_by == user
    assert receipt.status == ReceiptStatus.UPLOADED
    assert receipt.content_type == ReceiptImageType.PNG
    assert receipt.size_bytes == receipt.image.size
    assert receipt.result is None
    assert receipt.image.name.startswith(f"receipts/{fridge.pk}/")
    assert receipt.image.name.endswith(".png")


@pytest.mark.django_db
def test_create_receipt_keeps_no_metadata_of_the_photo(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    user = make_user("anna")
    fridge = create_fridge(user, "Дача")
    original = build_png()
    assert read_exif(original) != {}

    receipt = create_receipt(fridge, user, make_upload(original, name="чек.png"))

    stored = receipt.image.read()
    assert read_exif(stored) == {}
    assert b"Location" not in stored


@pytest.mark.django_db
def test_create_receipt_refuses_a_file_that_is_not_a_real_image(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    user = make_user("anna")
    fridge = create_fridge(user, "Дача")

    with pytest.raises(UnsupportedReceiptTypeError):
        create_receipt(fridge, user, make_upload(PNG_BYTES, name="fake.png"))

    assert not Receipt.objects.exists()
    assert not list(tmp_path.iterdir())


@pytest.mark.django_db
def test_create_receipt_saves_nothing_for_a_wrong_file(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    user = make_user("anna")
    fridge = create_fridge(user, "Дача")

    with pytest.raises(UnsupportedReceiptTypeError):
        create_receipt(fridge, user, make_upload(b"plain text", name="a.txt"))

    assert not Receipt.objects.exists()
    assert not list(tmp_path.iterdir())
