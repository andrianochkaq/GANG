import pytest

from apps.products.tests.factories import make_catalog_product, make_category
from apps.receipts.services.matching import match_catalog_product

pytestmark = pytest.mark.django_db


@pytest.fixture
def dairy():
    return make_category("dairy", "Молочне")


def test_the_same_name_matches_whatever_the_case(dairy):
    product = make_catalog_product(dairy, name="Молоко 2,5%")

    assert match_catalog_product("молоко 2,5%") == product


def test_an_alias_matches_whatever_the_case(dairy):
    product = make_catalog_product(dairy, name="Яйця курячі", aliases=["Яйця"])
    make_catalog_product(dairy, name="Молоко 2,5%", aliases=["Молочко"])

    assert match_catalog_product("яйця") == product


def test_a_longer_line_finds_the_product_inside_it(dairy):
    product = make_catalog_product(dairy, name="Молоко 2,5%")
    make_catalog_product(dairy, name="Сир кисломолочний", unit="g")

    assert match_catalog_product("Молоко Яготинське", "dairy") == product


def test_a_product_of_another_category_is_not_taken(dairy):
    sweets = make_category("sweets", "Солодощі")
    make_catalog_product(sweets, name="Шоколад чорний", unit="g")

    assert match_catalog_product("Шоколад чорний чорний", "dairy") is None


def test_an_unknown_name_has_no_match(dairy):
    make_catalog_product(dairy, name="Молоко 2,5%")

    assert match_catalog_product("Манго", "dairy") is None


def test_a_blank_name_has_no_match(dairy):
    make_catalog_product(dairy, name="Молоко 2,5%")

    assert match_catalog_product("   ") is None
