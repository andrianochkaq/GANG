"""Check a receipt photo and store it as a receipt.

The type is read from the bytes of the file, the size is limited, and
the metadata (EXIF: where and when the photo was taken) is removed
before the photo is saved: see ``core/uploads.py``.
"""

from django.db import transaction

from apps.receipts.models import Receipt, ReceiptImageType
from core.uploads import (
    InvalidImageError,
    UnsupportedUploadTypeError,
    UploadTooLargeError,
    check_image_upload,
    strip_image_metadata,
)
from core.uploads import detect_image_type as detect_content_type

MAX_RECEIPT_BYTES = 10 * 1024 * 1024

_ALLOWED_TYPES = tuple(image_type.value for image_type in ReceiptImageType)


class ReceiptTooLargeError(Exception):
    """The photo is bigger than ``MAX_RECEIPT_BYTES``."""


class UnsupportedReceiptTypeError(Exception):
    """The file is not a JPEG, PNG or HEIC image."""


def detect_image_type(header):
    """Name the image type from the first bytes of a file, or return ``None``.

    The bytes are trusted, not the file name or the type the browser sent.
    """
    content_type = detect_content_type(header)
    return ReceiptImageType(content_type) if content_type is not None else None


def validate_receipt_image(uploaded_file):
    """Return the image type of the file, or raise if it is not allowed."""
    try:
        content_type = check_image_upload(
            uploaded_file, MAX_RECEIPT_BYTES, _ALLOWED_TYPES
        )
    except UploadTooLargeError:
        raise ReceiptTooLargeError from None
    except UnsupportedUploadTypeError:
        raise UnsupportedReceiptTypeError from None
    return ReceiptImageType(content_type)


@transaction.atomic
def create_receipt(fridge, user, uploaded_file):
    """Store the photo, without its metadata, as a receipt (status ``uploaded``)."""
    image_type = validate_receipt_image(uploaded_file)
    try:
        clean_file = strip_image_metadata(uploaded_file, image_type.value)
    except InvalidImageError:
        # It starts like an image but is not one a viewer could open.
        raise UnsupportedReceiptTypeError from None
    return Receipt.objects.create(
        fridge=fridge,
        uploaded_by=user,
        image=clean_file,
        content_type=image_type,
        size_bytes=clean_file.size,
    )
