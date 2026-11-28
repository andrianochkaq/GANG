"""Checks of the bundled conversions file itself; no database needed."""

import json
from decimal import Decimal

import pytest

from apps.products.models import MeasureUnit
from apps.products.services.catalog_loader import DEFAULT_CATALOG_PATH
from apps.products.services.conversion_loader import DEFAULT_CONVERSIONS_PATH


def _read_json(path):
    with path.open(encoding="utf-8") as json_file:
        return json.load(json_file, parse_float=Decimal)


@pytest.fixture(scope="module")
def conversions():
    return _read_json(DEFAULT_CONVERSIONS_PATH)["conversions"]


def test_every_conversion_names_a_catalog_product(conversions):
    catalog_names = {
        product["name"] for product in _read_json(DEFAULT_CATALOG_PATH)["products"]
    }

    for entry in conversions:
        assert entry["product"] in catalog_names, entry["product"]


def test_measures_are_known_and_not_repeated(conversions):
    measures = {measure.value for measure in MeasureUnit}
    keys = [(entry["product"], entry["measure"]) for entry in conversions]

    assert all(entry["measure"] in measures for entry in conversions)
    assert len(keys) == len(set(keys))


def test_every_row_has_a_positive_weight_and_a_source(conversions):
    for entry in conversions:
        assert entry["grams"] > 0, entry
        assert entry["source"].strip(), entry
        assert entry["name_genitive"] == entry["name_genitive"].lower(), entry


def test_a_tablespoon_weighs_more_than_a_teaspoon(conversions):
    grams = {
        (entry["product"], entry["measure"]): entry["grams"] for entry in conversions
    }

    for product, measure in grams:
        if measure == MeasureUnit.TABLESPOON:
            assert grams[(product, measure)] > grams[(product, MeasureUnit.TEASPOON)]


def test_the_basic_products_are_covered(conversions):
    covered = {entry["product"] for entry in conversions}

    for name in ("Цукор білий", "Сіль кухонна", "Борошно пшеничне", "Рис білий"):
        assert name in covered
    for name in ("Масло вершкове 82,5%", "Олія соняшникова", "Молоко 2,5%"):
        assert name in covered
    assert "Вода питна" in covered
