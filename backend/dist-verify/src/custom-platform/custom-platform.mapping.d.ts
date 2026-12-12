export interface CanonicalSku {
    sku: string;
    price: number | null;
    stock: number;
    country: string;
    currency: string;
    variants: Record<string, string>;
}
export interface CanonicalProduct {
    id: string;
    price: number | null;
    stock: number;
    title: string;
    description: string;
    properties: Record<string, string>;
    images: string[];
    skus: CanonicalSku[];
    countries: string[];
}
export declare const PRODUCT_FIELDS: readonly ["id", "title", "price", "stock", "description", "properties", "images", "skus", "countries"];
export declare const SKU_FIELDS: readonly ["sku", "price", "stock", "country", "currency", "variants"];
export declare const ADDED_PRODUCT_FIELDS: readonly string[];
export declare const ADDED_SKU_FIELDS: readonly string[];
export type ProductField = (typeof PRODUCT_FIELDS)[number];
export type SkuField = (typeof SKU_FIELDS)[number];
export interface FieldMapping {
    wrapper: string;
    product: Record<ProductField, string>;
    sku: Record<SkuField, string>;
}
export declare const DEFAULT_MAPPING: FieldMapping;
export declare function normaliseMapping(raw: unknown): FieldMapping;
export declare function mapSku(s: CanonicalSku, m: FieldMapping): Record<string, unknown>;
export declare function mapProduct(p: CanonicalProduct, m: FieldMapping): Record<string, unknown>;
export declare function buildBody(products: CanonicalProduct[], m: FieldMapping): unknown;
export declare function feedUrl(baseUrl: string, path: string): string;
export declare function fingerprintMapping(m: FieldMapping): unknown;
