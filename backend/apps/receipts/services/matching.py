"""Match a receipt line to a catalog product.

A line is matched in this order, and the first hit wins:

1. a catalog product with the same name (case ignored);
2. a catalog product with the same alias (case ignored);
3. a catalog product whose name is found in the line, by ``pg_trgm``
   ``WORD_SIMILARITY``: "Молоко Яготинське" finds "Молоко 2,5%". Only
   products of the line's category are looked at, and the closest, then the
   shortest name, is taken.

No match gives ``None``: the person picks the product when confirming.
"""

from django.contrib.postgres.search import TrigramWordSimilarity
from django.db.models import BooleanField, F, Value
from django.db.models.expressions import RawSQL
from django.db.models.functions import Length

from apps.products.models import CatalogProduct

MIN_NAME_SIMILARITY = 0.5

ALIAS_EQUALS_SQL = """
    CASE
        WHEN jsonb_typeof("products_catalogproduct"."aliases") = 'array' THEN
            EXISTS (
                SELECT 1
                FROM jsonb_array_elements_text("products_catalogproduct"."aliases")
                    AS alias_item(alias_text)
                WHERE lower(alias_item.alias_text) = lower(%s)
            )
        ELSE FALSE
    END
"""


def match_catalog_product(name, category_slug=None):
    """Return the catalog product that fits the line, or ``None``."""
    name = name.strip()
    if not name:
        return None
    by_name = CatalogProduct.objects.filter(name__iexact=name).first()
    if by_name is not None:
        return by_name
    by_alias = (
        CatalogProduct.objects.annotate(
            has_alias=RawSQL(ALIAS_EQUALS_SQL, [name], output_field=BooleanField())
        )
        .filter(has_alias=True)
        .order_by("name")
        .first()
    )
    if by_alias is not None:
        return by_alias
    similar = CatalogProduct.objects.all()
    if category_slug:
        similar = similar.filter(category__slug=category_slug)
    return (
        similar.annotate(similarity=TrigramWordSimilarity(F("name"), Value(name)))
        .filter(similarity__gte=MIN_NAME_SIMILARITY)
        .order_by("-similarity", Length("name"), "name")
        .first()
    )
