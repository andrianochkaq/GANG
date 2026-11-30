import uuid

import pytest

from apps.products.serializers import ProductSuggestionSerializer
from apps.products.services.suggestions import suggest_products
from apps.products.tests.factories import make_catalog_product, make_category

pytestmark = pytest.mark.django_db


def make_product(name, grams_per_piece):
    product = make_catalog_product(make_category("dairy", "Молочне"), name=name)
    product.grams_per_piece = grams_per_piece
    product.save(update_fields=["grams_per_piece"])
    return product


def test_a_catalog_suggestion_carries_the_weight_of_a_piece():
    make_product("Сирок", 45)

    found = suggest_products(uuid.uuid4(), "Сир")

    assert [suggestion.grams_per_piece for suggestion in found] == [45]


def test_a_catalog_suggestion_without_a_piece_weight_has_none():
    make_product("Сметана", None)

    found = suggest_products(uuid.uuid4(), "Смет")

    assert [suggestion.grams_per_piece for suggestion in found] == [None]


def test_the_suggestion_serializer_sends_grams_per_piece():
    make_product("Сирок", 45)

    found = suggest_products(uuid.uuid4(), "Сир")
    data = ProductSuggestionSerializer(found, many=True).data

    assert data[0]["grams_per_piece"] == 45
