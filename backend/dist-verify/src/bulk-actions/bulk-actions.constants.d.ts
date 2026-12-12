import { type ProductStatus } from '../catalog/product-status';
export type BulkAction = 'price' | 'stock' | 'status';
export type BulkMarket = 'dropshipping' | 'services';
export declare const BULK_ACTIONS: readonly BulkAction[];
export declare const BULK_MARKETS: readonly BulkMarket[];
export declare const BULK_CHUNK_MAX = 200;
export declare const BULK_GATE_PERMISSION = "products.bulk";
export declare const BULK_PERMISSION: Record<BulkAction, string>;
export interface BulkColumn {
    key: string;
    label: string;
    required: boolean;
    hint: string;
    aliases: string[];
}
export declare function bulkColumns(action: BulkAction): BulkColumn[];
export type Parsed<T> = {
    ok: true;
    value: T | null;
} | {
    ok: false;
    error: string;
};
export declare function parseMoneyCell(raw: string | null | undefined, label: string): Parsed<string>;
export declare function parseStockCell(raw: string | null | undefined): Parsed<number>;
export declare function parseProductIdCell(raw: string | null | undefined): Parsed<number>;
export declare function parseToggleCell(raw: string | null | undefined, label: string): Parsed<boolean>;
export declare function parseStatusCell(raw: string | null | undefined): Parsed<ProductStatus>;
