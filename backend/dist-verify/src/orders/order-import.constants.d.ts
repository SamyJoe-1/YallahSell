import type { OrderStatus } from './order-status';
export declare const OPEN_STATUSES: readonly OrderStatus[];
export type SheetFieldKey = 'product' | 'name' | 'mobile' | 'address' | 'quantity' | 'codAmount' | 'reference' | 'city' | 'area' | 'note' | 'lat' | 'lng' | 'nationalAddress';
export interface SheetField {
    key: SheetFieldKey;
    label: string;
    required: boolean;
    type: 'text' | 'number' | 'money';
    aliases: readonly string[];
    hint: string;
}
export declare const SHEET_FIELDS: readonly SheetField[];
export declare const REQUIRED_FIELDS: readonly SheetFieldKey[];
export declare const ALIAS_INDEX: ReadonlyArray<{
    fragment: string;
    key: SheetFieldKey;
}>;
export type SkipReason = 'missing_field' | 'invalid_phone' | 'invalid_quantity' | 'invalid_cod' | 'unknown_sku' | 'merchant_mismatch' | 'sku_wrong_country' | 'sku_unpriced' | 'duplicate_open_order' | 'duplicate_in_file';
export declare const SKIP_MESSAGE: Record<SkipReason, string>;
export declare function skipMessage(reason: SkipReason, detail: string): string;
export declare const IMPORT_CHUNK_ROWS = 500;
export declare const IMPORT_MAX_ROWS = 50000;
