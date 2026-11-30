"""Checks for uploaded images: the real type, the size and the metadata.

Nothing the browser says is trusted: not the file name and not the
content type. The type is read from the first bytes of the file.

``strip_image_metadata`` removes what a photo carries besides its
pixels: EXIF (the place and the time it was taken, the phone model),
text chunks and thumbnails. A JPEG or a PNG is decoded and written
again; the orientation of the camera is applied to the pixels first, so
the picture is not turned. HEIC is passed on as it is, because Pillow
cannot read it: see ``is_metadata_stripped``.
"""

import io

from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError

JPEG_CONTENT_TYPE = "image/jpeg"
PNG_CONTENT_TYPE = "image/png"
HEIC_CONTENT_TYPE = "image/heic"

# The image types whose metadata can be removed here.
STRIPPABLE_CONTENT_TYPES = (JPEG_CONTENT_TYPE, PNG_CONTENT_TYPE)

# A photo of 50 megapixels is larger than any phone camera makes; a file
# that claims more is a decompression bomb.
MAX_IMAGE_PIXELS = 50_000_000
JPEG_QUALITY = 95
HEADER_LENGTH = 12

_JPEG_START = b"\xff\xd8\xff"
_PNG_START = b"\x89PNG\r\n\x1a\n"
# The brand after "ftyp" in the first bytes of a HEIC/HEIF file.
_HEIC_BRANDS = {b"heic", b"heix", b"heim", b"heis", b"hevc", b"hevx", b"mif1", b"msf1"}


class UploadTooLargeError(Exception):
    """The file is bigger than the limit."""


class UnsupportedUploadTypeError(Exception):
    """The bytes of the file are not one of the allowed image types."""


class InvalidImageError(Exception):
    """The file starts like an image but cannot be read as one."""


def detect_image_type(header):
    """Name the image type from the first bytes of a file, or return ``None``."""
    if header.startswith(_JPEG_START):
        return JPEG_CONTENT_TYPE
    if header.startswith(_PNG_START):
        return PNG_CONTENT_TYPE
    if header[4:8] == b"ftyp" and header[8:12] in _HEIC_BRANDS:
        return HEIC_CONTENT_TYPE
    return None


def check_image_upload(uploaded_file, max_bytes, allowed_types):
    """Return the content type of the file, or raise if it is not allowed.

    The size is checked before the file is read at all.
    """
    if uploaded_file.size > max_bytes:
        raise UploadTooLargeError
    uploaded_file.seek(0)
    header = uploaded_file.read(HEADER_LENGTH)
    uploaded_file.seek(0)
    content_type = detect_image_type(header)
    if content_type is None or content_type not in allowed_types:
        raise UnsupportedUploadTypeError
    return content_type


def is_metadata_stripped(content_type):
    """Whether ``strip_image_metadata`` removes the metadata of this type."""
    return content_type in STRIPPABLE_CONTENT_TYPES


def strip_image_metadata(uploaded_file, content_type):
    """Return the file without its metadata; raise ``InvalidImageError``.

    The result is a new file with the name of the upload. A type that
    cannot be stripped (HEIC) is returned unchanged.
    """
    if not is_metadata_stripped(content_type):
        uploaded_file.seek(0)
        return uploaded_file
    uploaded_file.seek(0)
    try:
        image = Image.open(uploaded_file)
        if image.width * image.height > MAX_IMAGE_PIXELS:
            raise InvalidImageError
        image.load()
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError) as error:
        raise InvalidImageError from error
    # The orientation lives in the EXIF that is about to go.
    image = ImageOps.exif_transpose(image)
    output = io.BytesIO()
    # Nothing but the pixels (and the colour profile) is passed to save():
    # Pillow writes no EXIF, text or thumbnail the caller did not give it.
    if content_type == JPEG_CONTENT_TYPE:
        if image.mode not in ("RGB", "L", "CMYK"):
            image = image.convert("RGB")
        image.save(
            output,
            format="JPEG",
            quality=JPEG_QUALITY,
            icc_profile=image.info.get("icc_profile"),
        )
    else:
        image.save(
            output,
            format="PNG",
            icc_profile=image.info.get("icc_profile"),
        )
    return ContentFile(output.getvalue(), name=uploaded_file.name)
