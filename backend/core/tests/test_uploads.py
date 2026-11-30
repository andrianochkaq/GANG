import io

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from core.tests.images import (
    EXIF_GPS_INFO,
    EXIF_MAKE,
    build_jpeg,
    build_png,
    read_exif,
)
from core.uploads import (
    JPEG_CONTENT_TYPE,
    PNG_CONTENT_TYPE,
    InvalidImageError,
    UnsupportedUploadTypeError,
    UploadTooLargeError,
    check_image_upload,
    detect_image_type,
    is_metadata_stripped,
    strip_image_metadata,
)

LIMIT_BYTES = 1000
ALLOWED_TYPES = (JPEG_CONTENT_TYPE, PNG_CONTENT_TYPE)
HEIC_BYTES = b"\x00\x00\x00\x18ftypheic" + b"0" * 20


def make_upload(content, name="photo.jpg"):
    return SimpleUploadedFile(name, content)


@pytest.mark.parametrize(
    ("header", "expected"),
    [
        (b"\xff\xd8\xff\xe0", "image/jpeg"),
        (b"\x89PNG\r\n\x1a\n", "image/png"),
        (b"\x00\x00\x00\x18ftypheic", "image/heic"),
        (b"GIF89a", None),
        (b"%PDF-1.7", None),
        (b"", None),
    ],
)
def test_the_type_is_read_from_the_bytes(header, expected):
    assert detect_image_type(header) == expected


def test_a_file_of_an_allowed_type_passes():
    upload = make_upload(build_jpeg())

    assert check_image_upload(upload, 10**6, ALLOWED_TYPES) == JPEG_CONTENT_TYPE
    assert upload.read(2) == b"\xff\xd8"


def test_a_file_over_the_limit_is_refused():
    upload = make_upload(b"\xff\xd8\xff" + b"0" * LIMIT_BYTES)

    with pytest.raises(UploadTooLargeError):
        check_image_upload(upload, LIMIT_BYTES, ALLOWED_TYPES)


def test_the_name_and_the_declared_type_are_not_trusted():
    upload = SimpleUploadedFile("a.jpg", b"%PDF-1.7 text", content_type="image/jpeg")

    with pytest.raises(UnsupportedUploadTypeError):
        check_image_upload(upload, 10**6, ALLOWED_TYPES)


def test_a_type_that_is_not_allowed_is_refused():
    with pytest.raises(UnsupportedUploadTypeError):
        check_image_upload(make_upload(HEIC_BYTES), 10**6, ALLOWED_TYPES)


def test_the_exif_of_a_jpeg_is_removed():
    upload = make_upload(build_jpeg())
    assert EXIF_MAKE in read_exif(upload.read())
    upload.seek(0)

    clean = strip_image_metadata(upload, JPEG_CONTENT_TYPE)

    content = clean.read()
    assert read_exif(content) == {}
    assert b"PhoneMaker" not in content
    assert EXIF_GPS_INFO not in read_exif(content)


def test_the_text_and_exif_of_a_png_are_removed():
    content = build_png()
    assert b"Location" in content

    clean = strip_image_metadata(make_upload(content, "a.png"), PNG_CONTENT_TYPE)

    result = clean.read()
    assert b"Location" not in result
    assert read_exif(result) == {}
    assert Image.open(io.BytesIO(result)).format == "PNG"


def test_the_orientation_is_applied_to_the_pixels():
    # Orientation 6 means "turn the picture"; without EXIF it must already be.
    upload = make_upload(build_jpeg(size=(40, 20), orientation=6))

    clean = strip_image_metadata(upload, JPEG_CONTENT_TYPE)

    assert Image.open(io.BytesIO(clean.read())).size == (20, 40)


def test_the_clean_file_keeps_the_name_and_knows_its_size():
    clean = strip_image_metadata(make_upload(build_jpeg(), "check.jpg"), "image/jpeg")

    assert clean.name == "check.jpg"
    assert clean.size == len(clean.read())


def test_a_file_that_only_starts_like_an_image_is_refused():
    upload = make_upload(b"\xff\xd8\xff\xe0" + b"0" * 20)

    with pytest.raises(InvalidImageError):
        strip_image_metadata(upload, JPEG_CONTENT_TYPE)


def test_an_image_with_too_many_pixels_is_refused(monkeypatch):
    monkeypatch.setattr("core.uploads.MAX_IMAGE_PIXELS", 100)

    with pytest.raises(InvalidImageError):
        strip_image_metadata(make_upload(build_jpeg(size=(40, 20))), "image/jpeg")


def test_heic_is_passed_on_unchanged():
    upload = make_upload(HEIC_BYTES, "a.heic")

    result = strip_image_metadata(upload, "image/heic")

    assert result.read() == HEIC_BYTES
    assert is_metadata_stripped("image/heic") is False
    assert is_metadata_stripped("image/jpeg") is True
