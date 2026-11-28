"""Barcode lookup: our catalog first, then Open Food Facts.

``look_up_barcode`` takes an EAN-8 or EAN-13 and returns what the add
product form needs: name, category (a slug), unit and nutrition per
100 g. The sources are tried in this order:

1. the catalog (``CatalogProduct.barcode``);
2. the cache of earlier Open Food Facts answers;
3. Open Food Facts itself.

Nothing is guessed: when no source knows the code the result is ``None``
and the app falls back to manual entry. A failed request to Open Food
Facts (timeout, server error) also gives ``None``, but is not cached, so
the next scan tries again.

Open Food Facts data is licensed under the Open Database License (ODbL):
every result from it carries ``attribution`` (source, license and a link
to the product page). Answers are cached for ``FOUND_CACHE_DAYS`` days,
and a code that Open Food Facts does not know for ``MISSING_CACHE_DAYS``.
"""

import json
import logging
import re
from dataclasses import asdict, dataclass
from decimal import Decimal, InvalidOperation
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen
from uuid import UUID

from django.conf import settings
from django.core.cache import cache

from apps.products.models import CatalogProduct, Category, ProductUnit

logger = logging.getLogger(__name__)

VALID_BARCODE_LENGTHS = (8, 13)
FOUND_CACHE_DAYS = 30
MISSING_CACHE_DAYS = 1
SECONDS_PER_DAY = 24 * 60 * 60
CACHE_KEY_PREFIX = "products:barcode:"

SOURCE_CATALOG = "catalog"
SOURCE_OPEN_FOOD_FACTS = "open_food_facts"

FALLBACK_CATEGORY_SLUG = "other"
KILOJOULES_PER_KCAL = Decimal("4.184")
MAX_KCAL_PER_100G = Decimal(900)
MAX_NUTRIENT_GRAMS_PER_100G = Decimal(100)
NUTRIENT_STEP = Decimal("0.1")

OPEN_FOOD_FACTS_LICENSE = "ODbL"
OPEN_FOOD_FACTS_LICENSE_URL = "https://opendatacommons.org/licenses/odbl/1-0/"
OPEN_FOOD_FACTS_FIELDS = (
    "product_name,product_name_uk,categories_tags,nutriments,quantity"
)

# A category tag of Open Food Facts is split into words («fruit-juices» is
# «fruit» and «juices»). The first rule with a keyword among the words
# wins, so the narrow groups come before the wide ones («milk-chocolates»
# is sweets, «fruit-juices» is a drink). A keyword also matches its plural
# with «s» or «es».
CATEGORY_KEYWORDS = (
    ("frozen", ("frozen",)),
    (
        "drinks",
        (
            "beverage",
            "water",
            "juice",
            "soda",
            "drink",
            "tea",
            "coffee",
            "beer",
            "wine",
        ),
    ),
    (
        "sweets",
        ("sweet", "chocolate", "candy", "biscuit", "confectionery", "snack"),
    ),
    (
        "dairy",
        (
            "dairy",
            "dairies",
            "milk",
            "cheese",
            "yogurt",
            "yoghurt",
            "butter",
            "cream",
            "kefir",
        ),
    ),
    ("meat-fish", ("meat", "fish", "sausage", "poultry", "seafood", "ham")),
    ("bakery", ("bread", "bakery", "pastry")),
    ("grains-pasta", ("cereal", "pasta", "rice", "grain", "flour")),
    ("vegetables", ("vegetable",)),
    ("fruits", ("fruit",)),
    ("sauces-spices", ("sauce", "spice", "condiment", "ketchup", "mayonnaise")),
)
PLURAL_SUFFIXES = ("", "s", "es")
WORD_SPLIT_PATTERN = re.compile(r"[^a-z]+")

_PACK_SIZE_PATTERN = re.compile(r"\d+(?:[.,]\d+)?\s*(kg|g|ml|cl|l)\b", re.IGNORECASE)
_UNIT_BY_PACK_SUFFIX = {
    "g": ProductUnit.GRAM,
    "kg": ProductUnit.GRAM,
    "ml": ProductUnit.MILLILITER,
    "cl": ProductUnit.MILLILITER,
    "l": ProductUnit.MILLILITER,
}


class InvalidBarcodeError(ValueError):
    """The text is not an EAN-8 or EAN-13 with a correct check digit."""


class OpenFoodFactsUnavailableError(Exception):
    """Open Food Facts did not answer in time or answered with an error."""


@dataclass(frozen=True)
class BarcodeProduct:
    """What is known about the product behind a barcode."""

    barcode: str
    name: str
    category: str | None
    unit: str
    kcal_per_100g: Decimal | None
    protein_per_100g: Decimal | None
    fat_per_100g: Decimal | None
    carbs_per_100g: Decimal | None
    source: str
    catalog_product: UUID | None = None
    attribution: dict | None = None


def is_valid_barcode(code):
    """Tell whether ``code`` is an EAN-8 or EAN-13 with a correct check digit."""
    if not code.isascii() or not code.isdigit():
        return False
    if len(code) not in VALID_BARCODE_LENGTHS:
        return False
    return _calculate_check_digit(code[:-1]) == int(code[-1])


def look_up_barcode(code):
    """Return the ``BarcodeProduct`` for ``code``, or ``None`` when unknown.

    Raises ``InvalidBarcodeError`` for a code that cannot be a real EAN.
    """
    code = code.strip()
    if not is_valid_barcode(code):
        raise InvalidBarcodeError(code)
    catalog_product = _find_catalog_product(code)
    if catalog_product is not None:
        return _build_catalog_result(catalog_product, code)
    return _look_up_open_food_facts(code)


def parse_open_food_facts_product(code, product):
    """Turn the ``product`` object of Open Food Facts into a result.

    Returns ``None`` when the product has no usable name.
    """
    name = (product.get("product_name_uk") or product.get("product_name") or "").strip()
    if not name:
        return None
    nutriments = product.get("nutriments") or {}
    return BarcodeProduct(
        barcode=code,
        name=name[:120],
        category=_pick_category_slug(product.get("categories_tags") or []),
        unit=_pick_unit(product.get("quantity") or ""),
        kcal_per_100g=_read_kcal(nutriments),
        protein_per_100g=_read_nutrient(nutriments, "proteins_100g"),
        fat_per_100g=_read_nutrient(nutriments, "fat_100g"),
        carbs_per_100g=_read_nutrient(nutriments, "carbohydrates_100g"),
        source=SOURCE_OPEN_FOOD_FACTS,
        attribution=_build_attribution(code),
    )


def fetch_open_food_facts_product(code):
    """Ask Open Food Facts for ``code``; return its ``product`` or ``None``.

    ``None`` means Open Food Facts does not know the code. Raises
    ``OpenFoodFactsUnavailableError`` when it could not be asked.
    """
    base_url = settings.OPEN_FOOD_FACTS_BASE_URL.rstrip("/")
    query = urlencode({"fields": OPEN_FOOD_FACTS_FIELDS})
    url = f"{base_url}/api/v2/product/{quote(code)}.json?{query}"
    request = Request(
        url,
        headers={"User-Agent": settings.OPEN_FOOD_FACTS_USER_AGENT},
    )
    try:
        with urlopen(  # noqa: S310 - the URL comes from settings
            request, timeout=settings.OPEN_FOOD_FACTS_TIMEOUT_SECONDS
        ) as response:
            payload = json.load(response)
    except HTTPError as error:
        if error.code == 404:
            return None
        raise OpenFoodFactsUnavailableError(str(error)) from error
    except (URLError, TimeoutError, ValueError, OSError) as error:
        raise OpenFoodFactsUnavailableError(str(error)) from error
    if not isinstance(payload, dict) or payload.get("status") != 1:
        return None
    product = payload.get("product")
    return product if isinstance(product, dict) else None


def _calculate_check_digit(body):
    total = sum(
        int(digit) * (3 if position % 2 == 0 else 1)
        for position, digit in enumerate(reversed(body))
    )
    return (10 - total % 10) % 10


def _find_catalog_product(code):
    products = CatalogProduct.objects.select_related("category")
    return products.filter(barcode=code).first()


def _build_catalog_result(product, code):
    return BarcodeProduct(
        barcode=code,
        name=product.name,
        category=product.category.slug,
        unit=product.default_unit,
        kcal_per_100g=product.kcal_per_100g,
        protein_per_100g=product.protein_per_100g,
        fat_per_100g=product.fat_per_100g,
        carbs_per_100g=product.carbs_per_100g,
        source=SOURCE_CATALOG,
        catalog_product=product.pk,
    )


def _look_up_open_food_facts(code):
    if not settings.OPEN_FOOD_FACTS_BASE_URL:
        return None
    cache_key = f"{CACHE_KEY_PREFIX}{code}"
    cached = cache.get(cache_key)
    if cached is not None:
        return BarcodeProduct(**cached["product"]) if cached["product"] else None
    try:
        product = fetch_open_food_facts_product(code)
    except OpenFoodFactsUnavailableError:
        logger.warning("Open Food Facts is unavailable for a barcode lookup")
        return None
    result = parse_open_food_facts_product(code, product) if product else None
    if result is None:
        cache.set(cache_key, {"product": None}, MISSING_CACHE_DAYS * SECONDS_PER_DAY)
        return None
    cache.set(
        cache_key, {"product": asdict(result)}, FOUND_CACHE_DAYS * SECONDS_PER_DAY
    )
    return result


def _build_attribution(code):
    return {
        "source": "Open Food Facts",
        "license": OPEN_FOOD_FACTS_LICENSE,
        "license_url": OPEN_FOOD_FACTS_LICENSE_URL,
        "url": f"https://world.openfoodfacts.org/product/{code}",
    }


def _pick_category_slug(tags):
    words = set()
    for tag in tags:
        words.update(WORD_SPLIT_PATTERN.split(tag.split(":", 1)[-1].lower()))
    for slug, keywords in CATEGORY_KEYWORDS:
        forms = {keyword + suffix for keyword in keywords for suffix in PLURAL_SUFFIXES}
        if words & forms:
            return _keep_existing_category(slug)
    return _keep_existing_category(FALLBACK_CATEGORY_SLUG)


def _keep_existing_category(slug):
    """Return ``slug`` when the catalog has that category, else ``None``."""
    if Category.objects.filter(slug=slug).exists():
        return slug
    return None


def _pick_unit(quantity_text):
    found = _PACK_SIZE_PATTERN.search(quantity_text)
    if found is None:
        return ProductUnit.PACK
    return _UNIT_BY_PACK_SUFFIX[found.group(1).lower()]


def _read_kcal(nutriments):
    kcal = _to_decimal(nutriments.get("energy-kcal_100g"))
    if kcal is None:
        kilojoules = _to_decimal(nutriments.get("energy_100g"))
        if kilojoules is None:
            return None
        kcal = kilojoules / KILOJOULES_PER_KCAL
    return _limit_amount(kcal, MAX_KCAL_PER_100G)


def _read_nutrient(nutriments, key):
    grams = _to_decimal(nutriments.get(key))
    if grams is None:
        return None
    return _limit_amount(grams, MAX_NUTRIENT_GRAMS_PER_100G)


def _to_decimal(value):
    if value is None or isinstance(value, bool):
        return None
    try:
        number = Decimal(str(value))
    except InvalidOperation:
        return None
    return number if number.is_finite() else None


def _limit_amount(amount, maximum):
    """Keep ``amount`` inside what the catalog stores: 0 to ``maximum``."""
    return min(max(amount, Decimal(0)), maximum).quantize(NUTRIENT_STEP)
