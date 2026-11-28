"""Loads the verified measurement conversions into the database.

The file (``fixtures/conversions.json``) lists one row per product and
spoon::

    {"conversions": [{"product": "Цукор білий", "name_genitive": "цукру",
                      "measure": "tsp", "grams": 4.2, "source": "..."}]}

Products are matched by catalog name, so load the catalog first. Loading
is idempotent and happens in one transaction: if any row is invalid,
nothing is saved and ``ConversionFileError`` is raised. Rows that are not
in the file are left alone.
"""

import json
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path

from django.core.exceptions import ValidationError
from django.db import transaction

from apps.products.models import CatalogProduct, MeasurementConversion

DEFAULT_CONVERSIONS_PATH = (
    Path(__file__).resolve().parent.parent / "fixtures" / "conversions.json"
)

_FIELDS = ("product", "name_genitive", "measure", "grams", "source")


class ConversionFileError(Exception):
    """The conversions file is missing, unreadable or has invalid content."""


@dataclass
class ConversionLoadResult:
    """How many rows a load created, changed or left as they were."""

    created: int = 0
    updated: int = 0
    unchanged: int = 0


def load_conversions_file(path=DEFAULT_CONVERSIONS_PATH):
    """Create or update the conversions of the file at ``path``."""
    entries = _read_entries(Path(path))
    products_by_name = {
        product.name: product for product in CatalogProduct.objects.all()
    }
    existing = {
        (row.catalog_product_id, row.measure): row
        for row in MeasurementConversion.objects.all()
    }
    result = ConversionLoadResult()
    seen_keys = set()
    with transaction.atomic():
        for entry in entries:
            values = _read_entry(entry, products_by_name)
            key = (values["catalog_product"].pk, values["measure"])
            if key in seen_keys:
                raise ConversionFileError(
                    f"{entry['product']} has {entry['measure']} listed twice."
                )
            seen_keys.add(key)
            _sync_row(existing.get(key), values, result)
    return result


def _read_entries(path):
    try:
        with path.open(encoding="utf-8") as conversions_file:
            data = json.load(conversions_file, parse_float=Decimal)
    except OSError as error:
        raise ConversionFileError(f"Cannot read {path}: {error.strerror}") from error
    except ValueError as error:
        raise ConversionFileError(f"{path} is not valid JSON: {error}") from error
    entries = data.get("conversions") if isinstance(data, dict) else None
    if not isinstance(entries, list):
        raise ConversionFileError('The file needs a "conversions" list.')
    return entries


def _read_entry(entry, products_by_name):
    if not isinstance(entry, dict):
        raise ConversionFileError("Every conversion must be a JSON object.")
    missing = [name for name in _FIELDS if name not in entry]
    if missing:
        raise ConversionFileError(
            f"A conversion is missing {', '.join(missing)}: {entry}"
        )
    product = products_by_name.get(entry["product"])
    if product is None:
        raise ConversionFileError(f"Unknown catalog product: {entry['product']}.")
    grams = entry["grams"]
    if isinstance(grams, int) and not isinstance(grams, bool):
        grams = Decimal(grams)
    if not isinstance(grams, Decimal):
        raise ConversionFileError(f"grams of {entry['product']} must be a number.")
    return {
        "catalog_product": product,
        "name_genitive": entry["name_genitive"],
        "measure": entry["measure"],
        "grams_per_measure": grams,
        "source": entry["source"],
    }


def _sync_row(row, values, result):
    if row is None:
        _save_valid(MeasurementConversion(**values))
        result.created += 1
        return
    has_changes = False
    for field_name, value in values.items():
        if getattr(row, field_name) != value:
            setattr(row, field_name, value)
            has_changes = True
    if has_changes:
        _save_valid(row)
        result.updated += 1
    else:
        result.unchanged += 1


def _save_valid(row):
    try:
        row.full_clean()
    except ValidationError as error:
        raise ConversionFileError(
            f"{row.catalog_product} is invalid: "
            + "; ".join(
                f"{field_name}: {' '.join(messages)}"
                for field_name, messages in error.message_dict.items()
            )
        ) from error
    row.save()
