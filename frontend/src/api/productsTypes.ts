// One name offered while typing (GET /api/fridges/<id>/items/suggestions/, FC-303).
export type ProductSuggestionSource = 'fridge' | 'catalog';

export type ProductSuggestion = {
  source: ProductSuggestionSource;
  name: string;
  unit: string;
  // Category slug.
  category: string;
  // Catalog link, or null for a name the fridge has but the catalog does not.
  catalogProduct: string | null;
  // Weight of one piece in grams, when the catalog knows it (adding food in
  // pieces needs it); absent or null otherwise.
  gramsPerPiece?: number | null;
};

// The product behind a barcode (GET /api/products/barcodes/<code>/, FC-407).
export type BarcodeAttribution = {
  source: string;
  license: string;
  licenseUrl: string;
  url: string;
};

export type BarcodeProduct = {
  barcode: string;
  name: string;
  // Category slug, or null when the source does not say.
  category: string | null;
  unit: string;
  source: 'catalog' | 'open_food_facts';
  catalogProduct: string | null;
  // Set for Open Food Facts only: its license (ODbL) asks to credit it.
  attribution: BarcodeAttribution | null;
};

export interface ProductsApi {
  suggestProducts(fridgeId: string, text: string): Promise<ProductSuggestion[]>;
  // null when no source knows the code; then the person types the product.
  lookupBarcode(barcode: string): Promise<BarcodeProduct | null>;
}

// ProductSuggestionQuerySerializer.q max_length on the backend.
export const PRODUCT_SEARCH_MAX_LENGTH = 120;
