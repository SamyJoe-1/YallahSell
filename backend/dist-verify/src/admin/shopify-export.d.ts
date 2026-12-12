export declare const SHOPIFY_FORMATS: readonly ["csv", "xlsx", "xls", "pdf", "xml", "json", "url"];
export type ShopifyFormat = (typeof SHOPIFY_FORMATS)[number];
export interface ShopifyVariant {
    sku: string;
    options: Array<{
        key: string;
        value: string;
    }>;
    country: string;
    currency: string;
    price: string;
    stock: number;
}
export interface ShopifyProduct {
    handle: string;
    title: string;
    body: string;
    type: string;
    tags: string;
    published: boolean;
    compareAtPrice: string;
    images: string[];
    variants: ShopifyVariant[];
}
export declare const SHOPIFY_COLUMNS: readonly ["Title", "URL handle", "Description", "Vendor", "Product category", "Type", "Tags", "Published on online store", "Status", "SKU", "Variant Barcodes", "Option1 name", "Option1 value", "Option1 Linked To", "Option2 name", "Option2 value", "Option2 Linked To", "Option3 name", "Option3 value", "Option3 Linked To", "Price", "Compare-at price", "Cost per item", "Charge tax", "Tax code", "Unit price total measure", "Unit price total measure unit", "Unit price base measure", "Unit price base measure unit", "Inventory tracker", "Inventory quantity", "Continue selling when out of stock", "Weight value (grams)", "Weight unit for display", "Requires shipping", "Fulfillment service", "Product image URL", "Image position", "Image alt text", "Variant image URL", "Gift card", "SEO title", "SEO description", "Color (product.metafields.shopify.color-pattern)", "Google Shopping / Google product category", "Google Shopping / Gender", "Google Shopping / Age group", "Google Shopping / Manufacturer part number (MPN)", "Google Shopping / Ad group name", "Google Shopping / Ads labels", "Google Shopping / Condition", "Google Shopping / Custom product", "Google Shopping / Custom label 0", "Google Shopping / Custom label 1", "Google Shopping / Custom label 2", "Google Shopping / Custom label 3", "Google Shopping / Custom label 4", "Packed product length", "Packed product width", "Packed product height", "Packed product dimension unit"];
export type ShopifyRow = Partial<Record<(typeof SHOPIFY_COLUMNS)[number], string>>;
export declare function shopifyCategory(name: string): string;
export declare function variantLabel(v: ShopifyVariant): string;
export declare function shopifyImageUrl(src: string): string;
export declare function toShopifyRows(products: ShopifyProduct[]): ShopifyRow[];
export declare function toCsv(rows: ShopifyRow[]): Buffer;
export declare function toInventoryCsv(products: ShopifyProduct[], location?: string): Buffer;
export declare function toXml(products: ShopifyProduct[]): Buffer;
