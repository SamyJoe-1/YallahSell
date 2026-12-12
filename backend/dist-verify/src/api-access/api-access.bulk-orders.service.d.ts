import { CacheService } from '../cache/cache.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { type SkipReason } from '../orders/order-import.constants';
import { OrderImportService } from '../orders/order-import.service';
import { OrderSheetService } from '../orders/order-sheet.service';
import type { OrderType } from '../orders/order-status';
export declare const BULK_IMPORT_MAX = 15;
export declare const BULK_FIND_MAX = 50;
export type BulkReason = SkipReason | 'duplicate_reference' | 'invalid_order';
export type Envelope<T> = {
    ok: true;
    data: T;
} | {
    ok: false;
    status: number;
    code: string;
    message: string;
};
export interface BulkResultItem {
    order: number;
    reference: string | null;
    status: 'imported' | 'skipped';
    orderId: string | null;
    reason: BulkReason | null;
    message: string | null;
    client: {
        name: string;
        phone: string;
    };
    products: string;
    warnings: string[];
}
export interface BulkImportData {
    summary: {
        received: number;
        imported: number;
        skipped: number;
    };
    scope: {
        country: string;
        orderType: OrderType;
        feeProfileId: number | null;
    };
    results: BulkResultItem[];
    report: {
        filename: string;
        contentType: string;
        url: string;
        expiresAt: string;
    } | null;
}
export declare function normaliseOrderType(v: unknown): OrderType | null | undefined;
export interface ParsedOrder {
    reference: string | null;
    name: string;
    phone: string;
    city: string;
    address: string;
    amount: string;
    area: string | null;
    nationalAddress: string | null;
    note: string | null;
    store: string | null;
    lines: Array<{
        sku: string;
        quantity: string;
    }>;
    extra: Record<string, string>;
    ignoredExtra: string[];
}
export type ParseResult = {
    ok: true;
    order: ParsedOrder;
} | {
    ok: false;
    reason: BulkReason;
    message: string;
    client: {
        name: string;
        phone: string;
    };
    products: string;
};
export declare function parseOrder(raw: unknown): ParseResult;
export declare class ApiAccessBulkOrdersService {
    private readonly db;
    private readonly cache;
    private readonly importer;
    private readonly sheets;
    private readonly logger;
    constructor(db: CatalogPrismaService, cache: CacheService, importer: OrderImportService, sheets: OrderSheetService);
    private resolveScope;
    importOrders(merchantId: bigint, body: unknown): Promise<Envelope<BulkImportData>>;
    private runImport;
    private saveExtras;
    private sweepReports;
    private buildReport;
    findOrders(merchantId: bigint, body: unknown): Promise<{
        ok: false;
        status: number;
        code: string;
        message: string;
    } | {
        ok: true;
        data: {
            by: string;
            summary: {
                requested: number;
                found: number;
                notFound: number;
            };
            found: {
                id: string;
                reference: string | null;
                agent: string | null;
                type: import("../prisma/catalog/generated").$Enums.OrderType;
                status: import("../prisma/catalog/generated").$Enums.OrderStatus;
                payment: import("../prisma/catalog/generated").$Enums.OrderPayment;
                country: string | null;
                currency: string;
                client: {
                    name: string;
                    phone: string;
                };
                total: string | null;
                items: {
                    sku: string;
                    kind: import("../prisma/catalog/generated").$Enums.OrderItemKind;
                    quantity: number;
                }[];
                createdAt: string;
                updatedAt: string;
            }[];
            notFound: string[];
        };
    }>;
}
