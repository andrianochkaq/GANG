"""Small real images for the upload tests."""

import io

from PIL import Image
from PIL.PngImagePlugin import PngInfo

# EXIF tags: Make, Model, DateTime, Orientation.
EXIF_MAKE = 0x010F
EXIF_MODEL = 0x0110
EXIF_DATE_TIME = 0x0132
EXIF_ORIENTATION = 0x0112
EXIF_GPS_INFO = 0x8825


def build_exif(orientation=1):
    """Return EXIF with a phone model, a time and a place."""
    exif = Image.Exif()
    exif[EXIF_MAKE] = "PhoneMaker"
    exif[EXIF_MODEL] = "Phone 12"
    exif[EXIF_DATE_TIME] = "2026:11:20 10:00:00"
    exif[EXIF_ORIENTATION] = orientation
    gps = exif.get_ifd(EXIF_GPS_INFO)
    gps[1] = "N"
    gps[2] = (50.0, 27.0, 0.0)
    gps[3] = "E"
    gps[4] = (30.0, 31.0, 0.0)
    return exif


def build_jpeg(size=(40, 20), orientation=1, with_exif=True):
    """Return the bytes of a JPEG; by default it carries EXIF."""
    output = io.BytesIO()
    image = Image.new("RGB", size, (200, 30, 30))
    options = {"exif": build_exif(orientation)} if with_exif else {}
    image.save(output, format="JPEG", **options)
    return output.getvalue()


def build_png(size=(40, 20), with_text=True):
    """Return the bytes of a PNG; by default it carries a text chunk."""
    output = io.BytesIO()
    info = PngInfo()
    if with_text:
        info.add_text("Location", "50.45, 30.52")
    image = Image.new("RGB", size, (30, 30, 200))
    image.save(output, format="PNG", pnginfo=info, exif=build_exif())
    return output.getvalue()


def read_exif(content):
    """Return the EXIF tags of the image in ``content`` (empty when none)."""
    exif = Image.open(io.BytesIO(content)).getexif()
    tags = dict(exif)
    gps = exif.get_ifd(EXIF_GPS_INFO)
    if gps:
        tags[EXIF_GPS_INFO] = dict(gps)
    return tags
