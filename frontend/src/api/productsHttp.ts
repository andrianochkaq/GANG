import { z } from 'zod';

import { toAuthApiError } from './authErrors';
import { apiClient } from './client';
import { fridgePath } from './fridgesHttp';
import type { BarcodeProduct, ProductSuggestion, ProductsApi } from './productsTypes';

export function suggestionsPath(fridgeId: string): string {
  return `${fridgePath(fridgeId)}items/suggestions/`;
}

const suggestionSchema = z.object({
  source: z.enum(['fridge', 'catalog']).catch('catalog'),
  name: z.string(),
  unit: z.string(),
  category: z.string(),
  catalog_product: z.string().nullable(),
  grams_per_piece: z.number().nullable().optional(),
});

const suggestionListSchema = z.object({ suggestions: z.array(suggestionSchema) });

export function toProductSuggestions(data: unknown): ProductSuggestion[] {
  return suggestionListSchema.parse(data).suggestions.map((row) => ({
    source: row.source,
    name: row.name,
    unit: row.unit,
    category: row.category,
    catalogProduct: row.catalog_product,
    // Only when the backend sent it, so rows without it stay as they were.
    ...(row.grams_per_piece !== undefined && { gramsPerPiece: row.grams_per_piece }),
  }));
}

export function barcodePath(barcode: string): string {
  return `/api/products/barcodes/${encodeURIComponent(barcode)}/`;
}

const barcodeSchema = z.object({
  barcode: z.string(),
  name: z.string(),
  category: z.string().nullable(),
  unit: z.string(),
  source: z.enum(['catalog', 'open_food_facts']).catch('catalog'),
  catalog_product: z.string().nullable(),
  attribution: z
    .object({ source: z.string(), license: z.string(), license_url: z.string(), url: z.string() })
    .nullable()
    .optional(),
});

export function toBarcodeProduct(data: unknown): BarcodeProduct {
  const row = barcodeSchema.parse(data);
  return {
    barcode: row.barcode,
    name: row.name,
    category: row.category || null,
    unit: row.unit,
    source: row.source,
    catalogProduct: row.catalog_product,
    attribution: row.attribution
      ? {
          source: row.attribution.source,
          license: row.attribution.license,
          licenseUrl: row.attribution.license_url,
          url: row.attribution.url,
        }
      : null,
  };
}

const HTTP_NOT_FOUND = 404;

export const httpProductsApi: ProductsApi = {
  async suggestProducts(fridgeId, text) {
    try {
      const response = await apiClient.get(suggestionsPath(fridgeId), { params: { q: text } });
      return toProductSuggestions(response.data);
    } catch (error) {
      throw toAuthApiError(error);
    }
  },
  async lookupBarcode(barcode) {
    try {
      const response = await apiClient.get(barcodePath(barcode));
      return toBarcodeProduct(response.data);
    } catch (error) {
      const apiError = toAuthApiError(error);
      // barcode_not_found: no source knows it, which is an answer, not a failure.
      if (apiError.status === HTTP_NOT_FOUND) return null;
      throw apiError;
    }
  },
};
