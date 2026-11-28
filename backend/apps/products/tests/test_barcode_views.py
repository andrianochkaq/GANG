import pytest
from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APIClient

from apps.products.services import barcode
from apps.products.tests.factories import make_catalog_product, make_category, make_user

pytestmark = pytest.mark.django_db

VALID_EAN_13 = "4820024700016"
UNKNOWN_EAN_13 = "5901234123457"

LOCAL_MEMORY_CACHE = {
    "default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}
}


def barcode_url(code):
    return f"/api/products/barcodes/{code}/"


@pytest.fixture(autouse=True)
def use_memory_cache():
    with override_settings(CACHES=LOCAL_MEMORY_CACHE):
        cache.clear()
        yield
        cache.clear()


@pytest.fixture
def api_client():
    client = APIClient()
    client.force_authenticate(user=make_user("anna"))
    return client


@pytest.fixture
def open_food_facts(monkeypatch):
    state = {"calls": [], "answer": None}

    def fake_fetch(code):
        state["calls"].append(code)
        return state["answer"]

    monkeypatch.setattr(barcode, "fetch_open_food_facts_product", fake_fetch)
    return state


def test_barcode_lookup_returns_a_catalog_product_with_its_category(
    api_client, open_food_facts
):
    dairy = make_category("dairy", "Молочне")
    product = make_catalog_product(dairy, name="Кефір", barcode=VALID_EAN_13)

    response = api_client.get(barcode_url(VALID_EAN_13))

    assert response.status_code == 200
    assert response.data["name"] == "Кефір"
    assert response.data["category"] == "dairy"
    assert response.data["unit"] == "ml"
    assert response.data["kcal_per_100g"] == "52.0"
    assert response.data["source"] == "catalog"
    assert str(response.data["catalog_product"]) == str(product.pk)
    assert response.data["attribution"] is None
    assert open_food_facts["calls"] == []


def test_barcode_lookup_returns_an_open_food_facts_product_with_attribution(
    api_client, open_food_facts
):
    make_category("dairy", "Молочне")
    open_food_facts["answer"] = {
        "product_name_uk": "Йогурт",
        "categories_tags": ["en:yogurts"],
        "quantity": "250 g",
        "nutriments": {"energy-kcal_100g": 60, "proteins_100g": 4},
    }

    response = api_client.get(barcode_url(UNKNOWN_EAN_13))

    assert response.status_code == 200
    assert response.data["name"] == "Йогурт"
    assert response.data["category"] == "dairy"
    assert response.data["unit"] == "g"
    assert response.data["kcal_per_100g"] == "60.0"
    assert response.data["fat_per_100g"] is None
    assert response.data["source"] == "open_food_facts"
    assert response.data["catalog_product"] is None
    assert response.data["attribution"]["source"] == "Open Food Facts"
    assert response.data["attribution"]["license"] == "ODbL"


def test_barcode_lookup_returns_404_for_an_unknown_barcode(api_client, open_food_facts):
    response = api_client.get(barcode_url(UNKNOWN_EAN_13))

    assert response.status_code == 404
    assert response.data["code"] == "barcode_not_found"


def test_barcode_lookup_returns_400_for_a_wrong_barcode(api_client, open_food_facts):
    response = api_client.get(barcode_url("4820024700017"))

    assert response.status_code == 400
    assert response.data["code"] == "invalid_barcode"
    assert open_food_facts["calls"] == []


def test_barcode_lookup_needs_a_signed_in_user(open_food_facts):
    response = APIClient().get(barcode_url(VALID_EAN_13))

    assert response.status_code == 401
