export type KeyRequirement = 'required' | 'optional';
export interface OrderKey {
    key: string;
    labelKey: string;
    requirement: KeyRequirement;
    hint?: string;
}
export declare const ORDER_KEYS: readonly OrderKey[];
export declare const PRODUCT_KEYS: readonly OrderKey[];
export declare const PRODUCTS_GROUP = "Products";
export declare function isOrderKey(key: string): boolean;
export declare function isProductKey(key: string): boolean;
export declare const REQUIRED_ORDER_KEYS: string[];
export declare const REQUIRED_PRODUCT_KEYS: string[];
export type MappingDocument = Record<string, string | Record<string, string>>;
export interface MappingInput {
    fields: Record<string, string>;
    products: Record<string, string>;
    extras?: Record<string, string>;
}
export declare class MappingError extends Error {
}
export declare function buildMappingDocument(input: MappingInput): MappingDocument;
export declare function invertMapping(doc: MappingDocument): {
    fields: Map<string, string>;
    products: Map<string, string>;
};
export declare function readMappingDocument(raw: unknown): MappingInput;
