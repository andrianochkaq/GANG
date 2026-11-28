"""Check a receipt photo and store it as a receipt."""

from django.db import transaction

from apps.receipts.models import Receipt, ReceiptImageType

MAX_RECEIPT_BYTES = 10 * 1024 * 1024

_JPEG_START = b"\xff\xd8\xff"
_PNG_START = b"\x89PNG\r\n\x1a\n"
# The brand after "ftyp" in the first bytes of a HEIC/HEIF file.
_HEIC_BRANDS = {b"heic", b"heix", b"heim", b"heis", b"hevc", b"hevx", b"mif1", b"msf1"}
_HEADER_LENGTH = 12


class ReceiptTooLargeError(Exception):
    """The photo is bigger than ``MAX_RECEIPT_BYTES``."""


class UnsupportedReceiptTypeError(Exception):
    """The file is not a JPEG, PNG or HEIC image."""


def detect_image_type(header):
    """Name the image type from the first bytes of a file, or return ``None``.

    The bytes are trusted, not the file name or the type the browser sent.
    """
    if header.startswith(_JPEG_START):
        return ReceiptImageType.JPEG
    if header.startswith(_PNG_START):
        return ReceiptImageType.PNG
    if header[4:8] == b"ftyp" and header[8:12] in _HEIC_BRANDS:
        return ReceiptImageType.HEIC
    return None


def validate_receipt_image(uploaded_file):
    """Return the image type of the file, or raise if it is not allowed."""
    if uploaded_file.size > MAX_RECEIPT_BYTES:
        raise ReceiptTooLargeError
    uploaded_file.seek(0)
    header = uploaded_file.read(_HEADER_LENGTH)
    uploaded_file.seek(0)
    image_type = detect_image_type(header)
    if image_type is None:
        raise UnsupportedReceiptTypeError
    return image_type


@transaction.atomic
def create_receipt(fridge, user, uploaded_file):
    """Store the photo as a new receipt with the status ``uploaded``."""
    image_type = validate_receipt_image(uploaded_file)
    return Receipt.objects.create(
        fridge=fridge,
        uploaded_by=user,
        image=uploaded_file,
        content_type=image_type,
        size_bytes=uploaded_file.size,
    )
