import io
import json
from decimal import Decimal
from urllib.error import HTTPError, URLError

import pytest
from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.test import override_settings

from apps.products.models import CatalogProduct
from apps.products.services import barcode
from apps.products.services.barcode import (
    InvalidBarcodeError,
    OpenFoodFactsUnavailableError,
    is_valid_barcode,
    look_up_barcode,
    parse_open_food_facts_product,
)
from apps.products.tests.factories import make_catalog_product, make_category

pytestmark = pytest.mark.django_db

VALID_EAN_13 = "4820024700016"
OTHER_EAN_13 = "5901234123457"
VALID_EAN_8 = "96385074"

LOCAL_MEMORY_CACHE = {
    "default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}
}


@pytest.fixture(autouse=True)
def use_memory_cache():
    with override_settings(CACHES=LOCAL_MEMORY_CACHE):
        cache.clear()
        yield
        cache.clear()


@pytest.fixture
def dairy():
    return make_category("dairy", "Молочне")


@pytest.fixture
def other():
    return make_category("other", "Інше")


@pytest.fixture
def fetch_calls(monkeypatch):
    """Replace the request to Open Food Facts; ``answer`` is what it returns."""
    state = {"calls": [], "answer": None, "error": None}

    def fake_fetch(code):
        state["calls"].append(code)
        if state["error"]:
            raise state["error"]
        return state["answer"]

    monkeypatch.setattr(barcode, "fetch_open_food_facts_product", fake_fetch)
    return state


def make_open_food_facts_product(**extra):
    product = {
        "product_name": "Kefir",
        "product_name_uk": "Кефір 1%",
        "categories_tags": ["en:dairies", "en:fermented-milk-products"],
        "quantity": "900 ml",
        "nutriments": {
            "energy-kcal_100g": 40,
            "proteins_100g": 3,
            "fat_100g": 1,
            "carbohydrates_100g": 4.0,
        },
    }
    product.update(extra)
    return product


@pytest.mark.parametrize("code", [VALID_EAN_13, OTHER_EAN_13, VALID_EAN_8])
def test_is_valid_barcode_accepts_ean_8_and_ean_13(code):
    assert is_valid_barcode(code) is True


@pytest.mark.parametrize(
    "code",
    ["", "abc", "4820024700017", "482002470001", "123456789012345", "4820024 00016"],
)
def test_is_valid_barcode_rejects_bad_codes(code):
    assert is_valid_barcode(code) is False


def test_look_up_barcode_rejects_a_wrong_check_digit():
    with pytest.raises(InvalidBarcodeError):
        look_up_barcode("4820024700017")


def test_look_up_barcode_finds_a_catalog_product_without_asking_open_food_facts(
    dairy, fetch_calls
):
    product = make_catalog_product(dairy, name="Кефір", barcode=VALID_EAN_13)

    found = look_up_barcode(f" {VALID_EAN_13} ")

    assert found.name == "Кефір"
    assert found.category == "dairy"
    assert found.unit == "ml"
    assert found.kcal_per_100g == Decimal("52")
    assert found.source == "catalog"
    assert found.catalog_product == product.pk
    assert found.attribution is None
    assert fetch_calls["calls"] == []


def test_look_up_barcode_uses_open_food_facts_for_an_unknown_code(dairy, fetch_calls):
    fetch_calls["answer"] = make_open_food_facts_product()

    found = look_up_barcode(VALID_EAN_13)

    assert found.name == "Кефір 1%"
    assert found.category == "dairy"
    assert found.unit == "ml"
    assert found.kcal_per_100g == Decimal("40.0")
    assert found.source == "open_food_facts"
    assert found.catalog_product is None
    assert found.attribution["license"] == "ODbL"
    assert found.attribution["url"].endswith(f"/product/{VALID_EAN_13}")


def test_look_up_barcode_caches_an_open_food_facts_answer(dairy, fetch_calls):
    fetch_calls["answer"] = make_open_food_facts_product()

    first = look_up_barcode(VALID_EAN_13)
    second = look_up_barcode(VALID_EAN_13)

    assert second == first
    assert fetch_calls["calls"] == [VALID_EAN_13]


def test_look_up_barcode_caches_an_unknown_code(fetch_calls):
    assert look_up_barcode(VALID_EAN_13) is None
    assert look_up_barcode(VALID_EAN_13) is None
    assert fetch_calls["calls"] == [VALID_EAN_13]


def test_look_up_barcode_does_not_cache_a_failed_request(fetch_calls):
    fetch_calls["error"] = OpenFoodFactsUnavailableError("timeout")

    assert look_up_barcode(VALID_EAN_13) is None
    assert look_up_barcode(VALID_EAN_13) is None
    assert fetch_calls["calls"] == [VALID_EAN_13, VALID_EAN_13]


def test_look_up_barcode_treats_a_nameless_product_as_unknown(fetch_calls):
    fetch_calls["answer"] = make_open_food_facts_product(
        product_name="", product_name_uk=" "
    )

    assert look_up_barcode(VALID_EAN_13) is None


@override_settings(OPEN_FOOD_FACTS_BASE_URL="")
def test_look_up_barcode_skips_open_food_facts_when_it_is_turned_off(fetch_calls):
    assert look_up_barcode(VALID_EAN_13) is None
    assert fetch_calls["calls"] == []


def test_parse_open_food_facts_product_prefers_the_ukrainian_name():
    parsed = parse_open_food_facts_product(VALID_EAN_13, make_open_food_facts_product())

    assert parsed.name == "Кефір 1%"


def test_parse_open_food_facts_product_falls_back_to_the_generic_name():
    product = make_open_food_facts_product(product_name_uk=None)

    assert parse_open_food_facts_product(VALID_EAN_13, product).name == "Kefir"


@pytest.mark.parametrize(
    ("quantity", "unit"),
    [
        ("500 g", "g"),
        ("1,5 kg", "g"),
        ("33 cl", "ml"),
        ("1 l", "ml"),
        ("6 x 100", "pack"),
        ("", "pack"),
    ],
)
def test_parse_open_food_facts_product_reads_the_unit_from_the_pack_size(
    quantity, unit
):
    product = make_open_food_facts_product(quantity=quantity)

    assert parse_open_food_facts_product(VALID_EAN_13, product).unit == unit


@pytest.mark.parametrize(
    ("tags", "slug"),
    [
        (["en:frozen-foods"], "frozen"),
        (["en:beverages", "en:fruit-juices"], "drinks"),
        (["en:milk-chocolates"], "sweets"),
        (["en:cheeses"], "dairy"),
        (["en:meats"], "meat-fish"),
        (["en:breads"], "bakery"),
        (["en:pastas"], "grains-pasta"),
        (["en:fresh-vegetables"], "vegetables"),
        (["en:fruits"], "fruits"),
        (["en:ketchup"], "sauces-spices"),
        (["en:steaks"], "other"),
        (["en:something-else"], "other"),
        ([], "other"),
    ],
)
def test_parse_open_food_facts_product_maps_categories(tags, slug):
    for category_slug in (
        "frozen",
        "drinks",
        "sweets",
        "dairy",
        "meat-fish",
        "bakery",
        "grains-pasta",
        "vegetables",
        "fruits",
        "sauces-spices",
        "other",
    ):
        make_category(category_slug, category_slug)
    product = make_open_food_facts_product(categories_tags=tags)

    assert parse_open_food_facts_product(VALID_EAN_13, product).category == slug


def test_parse_open_food_facts_product_gives_no_category_when_the_catalog_has_none():
    parsed = parse_open_food_facts_product(VALID_EAN_13, make_open_food_facts_product())

    assert parsed.category is None


def test_parse_open_food_facts_product_converts_kilojoules_when_kcal_is_missing():
    product = make_open_food_facts_product(nutriments={"energy_100g": 418.4})

    parsed = parse_open_food_facts_product(VALID_EAN_13, product)

    assert parsed.kcal_per_100g == Decimal("100.0")
    assert parsed.protein_per_100g is None


def test_parse_open_food_facts_product_keeps_nutrition_in_the_catalog_range():
    nutriments = {"energy-kcal_100g": 5000, "fat_100g": -1, "proteins_100g": "x"}
    product = make_open_food_facts_product(nutriments=nutriments)

    parsed = parse_open_food_facts_product(VALID_EAN_13, product)

    assert parsed.kcal_per_100g == Decimal("900.0")
    assert parsed.fat_per_100g == Decimal("0.0")
    assert parsed.protein_per_100g is None


class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *exc_info):
        self.close()


def fake_urlopen_returning(payload, requests):
    def fake_urlopen(request, timeout):
        requests.append((request, timeout))
        return FakeResponse(json.dumps(payload).encode())

    return fake_urlopen


def test_fetch_open_food_facts_product_sends_a_user_agent_and_a_timeout(monkeypatch):
    requests = []
    payload = {"status": 1, "product": {"product_name": "Kefir"}}
    monkeypatch.setattr(barcode, "urlopen", fake_urlopen_returning(payload, requests))

    product = barcode.fetch_open_food_facts_product(VALID_EAN_13)

    request, timeout = requests[0]
    assert product == {"product_name": "Kefir"}
    assert f"/api/v2/product/{VALID_EAN_13}.json" in request.full_url
    assert request.get_header("User-agent").startswith("FreeCook/")
    assert timeout == 5


def test_fetch_open_food_facts_product_gives_none_when_the_status_is_zero(monkeypatch):
    payload = {"status": 0, "status_verbose": "product not found"}
    monkeypatch.setattr(barcode, "urlopen", fake_urlopen_returning(payload, []))

    assert barcode.fetch_open_food_facts_product(VALID_EAN_13) is None


@pytest.mark.parametrize(
    ("error", "is_unknown"),
    [
        (HTTPError("u", 404, "Not Found", {}, None), True),
        (HTTPError("u", 500, "Server Error", {}, None), False),
        (URLError("offline"), False),
        (TimeoutError("slow"), False),
    ],
)
def test_fetch_open_food_facts_product_handles_errors(monkeypatch, error, is_unknown):
    def fail(request, timeout):
        raise error

    monkeypatch.setattr(barcode, "urlopen", fail)

    if is_unknown:
        assert barcode.fetch_open_food_facts_product(VALID_EAN_13) is None
    else:
        with pytest.raises(OpenFoodFactsUnavailableError):
            barcode.fetch_open_food_facts_product(VALID_EAN_13)


def test_catalog_barcode_must_be_unique(dairy):
    make_catalog_product(dairy, name="Кефір", barcode=VALID_EAN_13)

    with pytest.raises(Exception):  # noqa: B017 - IntegrityError of the database
        CatalogProduct.objects.create(
            name="Інший кефір",
            category=dairy,
            default_unit="ml",
            kcal_per_100g=1,
            protein_per_100g=1,
            fat_per_100g=1,
            carbs_per_100g=1,
            default_shelf_days=7,
            barcode=VALID_EAN_13,
        )


def test_catalog_barcode_allows_many_products_without_one(dairy):
    make_catalog_product(dairy, name="Кефір")
    make_catalog_product(dairy, name="Ряжанка")

    assert CatalogProduct.objects.filter(barcode__isnull=True).count() == 2


def test_catalog_barcode_must_be_digits(dairy):
    product = make_catalog_product(dairy, name="Кефір", barcode="abc")

    with pytest.raises(ValidationError):
        product.full_clean()
