import json
from decimal import Decimal

import pytest

from apps.products.models import MeasurementConversion
from apps.products.services.catalog_loader import load_catalog_file
from apps.products.services.conversion_loader import (
    ConversionFileError,
    load_conversions_file,
)

pytestmark = pytest.mark.django_db


@pytest.fixture
def catalog():
    load_catalog_file()


def write_file(tmp_path, entries):
    path = tmp_path / "conversions.json"
    path.write_text(json.dumps({"conversions": entries}), encoding="utf-8")
    return path


def make_entry(**changes):
    entry = {
        "product": "Цукор білий",
        "name_genitive": "цукру",
        "measure": "tsp",
        "grams": 5.0,
        "source": "Test table",
    }
    return {**entry, **changes}


def test_bundled_file_loads_every_row(catalog):
    result = load_conversions_file()

    assert result.created == MeasurementConversion.objects.count()
    assert result.updated == 0


def test_second_load_changes_nothing(catalog):
    load_conversions_file()

    result = load_conversions_file()

    assert result.created == 0
    assert result.updated == 0
    assert result.unchanged == MeasurementConversion.objects.count()


def test_changed_weight_updates_the_row(catalog, tmp_path):
    load_conversions_file(write_file(tmp_path, [make_entry()]))

    result = load_conversions_file(write_file(tmp_path, [make_entry(grams=4.5)]))

    assert result.updated == 1
    assert MeasurementConversion.objects.get().grams_per_measure == Decimal("4.5")


def test_unknown_product_is_rejected(catalog, tmp_path):
    path = write_file(tmp_path, [make_entry(product="Немає такого")])

    with pytest.raises(ConversionFileError, match="Unknown catalog product"):
        load_conversions_file(path)


def test_invalid_row_saves_nothing(catalog, tmp_path):
    path = write_file(tmp_path, [make_entry(), make_entry(measure="cup")])

    with pytest.raises(ConversionFileError):
        load_conversions_file(path)

    assert MeasurementConversion.objects.count() == 0


def test_repeated_row_is_rejected(catalog, tmp_path):
    path = write_file(tmp_path, [make_entry(), make_entry(grams=6.0)])

    with pytest.raises(ConversionFileError, match="listed twice"):
        load_conversions_file(path)


@pytest.mark.parametrize("entry", [{"product": "Цукор білий"}, "text"])
def test_incomplete_entry_is_rejected(catalog, tmp_path, entry):
    with pytest.raises(ConversionFileError):
        load_conversions_file(write_file(tmp_path, [entry]))


def test_missing_file_is_rejected(tmp_path):
    with pytest.raises(ConversionFileError, match="Cannot read"):
        load_conversions_file(tmp_path / "nothing.json")


def test_file_without_the_list_is_rejected(tmp_path):
    path = tmp_path / "conversions.json"
    path.write_text("{}", encoding="utf-8")

    with pytest.raises(ConversionFileError, match="conversions"):
        load_conversions_file(path)
