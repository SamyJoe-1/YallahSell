import { CanActivate, ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiAccessService } from './api-access.service';
import { ApiAccessDataService } from './api-access.data.service';
import { ApiAccessBulkOrdersService } from './api-access.bulk-orders.service';
export declare class InternalSecretGuard implements CanActivate {
    private readonly config;
    constructor(config: ConfigService);
    canActivate(ctx: ExecutionContext): boolean;
}
export declare class ApiAccessInternalController {
    private readonly keys;
    private readonly data;
    private readonly bulk;
    constructor(keys: ApiAccessService, data: ApiAccessDataService, bulk: ApiAccessBulkOrdersService);
    verify(b: unknown): Promise<{
        key: import("./api-access.service").VerifiedKey | null;
    }>;
    logs(b: unknown): Promise<{
        written: number;
    }>;
    listOrders(b: unknown): Promise<{
        data: {
            id: string;
            reference: string | null;
            type: import("src/prisma/catalog/generated").$Enums.OrderType;
            status: import("src/prisma/catalog/generated").$Enums.OrderStatus;
            countryId: number;
            currency: string;
            client: {
                name: string;
                phone: string;
            };
            firstProduct: string | null;
            total: string;
            payment: import("src/prisma/catalog/generated").$Enums.OrderPayment;
            callAttempts: number;
            createdAt: string;
            updatedAt: string;
        }[];
        meta: {
            page: number;
            perPage: number;
            total: number;
            totalPages: number;
        };
    }>;
    findOrder(b: unknown): Promise<{
        data: {
            id: string;
            reference: string | null;
            awb: string | null;
            agent: string | null;
            type: "drop_shipping" | "call_center" | "logistic" | "full_operation";
            status: "pending" | "delivered" | "returned" | "confirmed" | "cancelled" | "processing" | "no_answer" | "duplicated" | "wfd" | "dip" | "delayed";
            payment: "refunded" | "unpaid" | "paid";
            country: string | null;
            currency: string | null;
            client: {
                name: string | null;
                phone: string;
                altPhone: string | null;
                email: string | null;
                city: string | null;
                area: string | null;
                address: string | null;
                nationalAddress: string | null;
                note: string | null;
            };
            totals: {
                products: string | null;
                grand: string | null;
                payable: string | null;
            };
            items: {
                sku: string | null;
                title: string | null;
                kind: string;
                quantity: number;
                unitPrice: string | null;
                lineTotal: string | null;
                variety: string | null;
            }[];
            calls: {
                attempts: number;
                log: {
                    channel: string;
                    result: string;
                    note: string | null;
                    at: string | null;
                }[];
            };
            delayedTo: string | null;
            cancelReason: string | null;
            extra: Record<string, string>;
            statusHistory: import("./api-access.data.service").FlowEntry[];
            createdAt: string | null;
            updatedAt: string | null;
        };
    }>;
    productBySku(b: unknown): Promise<{
        data: {
            sku: string;
            country: string;
            currency: string;
            variants: Record<string, string>;
            product: {
                id: string;
                title: string;
                titleAr: string;
                description: string | null;
                images: string[];
                properties: Record<string, string>;
            };
            price: string | null;
            stock: number;
            active: boolean;
            stockUpdatedAt: string | null;
        }[];
        meta: {
            source: "marketplace" | "own";
        };
    }>;
    bulkImport(b: unknown): Promise<import("./api-access.bulk-orders.service").Envelope<import("./api-access.bulk-orders.service").BulkImportData>>;
    bulkFind(b: unknown): Promise<{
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
                type: import("src/prisma/catalog/generated").$Enums.OrderType;
                status: import("src/prisma/catalog/generated").$Enums.OrderStatus;
                payment: import("src/prisma/catalog/generated").$Enums.OrderPayment;
                country: string | null;
                currency: string;
                client: {
                    name: string;
                    phone: string;
                };
                total: string | null;
                items: {
                    sku: string;
                    kind: import("src/prisma/catalog/generated").$Enums.OrderItemKind;
                    quantity: number;
                }[];
                createdAt: string;
                updatedAt: string;
            }[];
            notFound: string[];
        };
    }>;
    operationalFees(): Promise<{
        data: Record<string, unknown>;
    }>;
    marketplace(b: unknown): Promise<{
        data: {
            id: string;
            title: string;
            titleAr: string;
            description: string | null;
            images: string[];
            properties: Record<string, string>;
            countries: string[];
            stockUpdatedAt: string | null;
            skus: {
                sku: string;
                country: string;
                currency: string;
                variants: Record<string, string>;
                price: string | null;
                stock: number;
                updatedAt: string | null;
            }[];
        }[];
        meta: {
            page: number;
            perPage: number;
            total: number;
            totalPages: number;
        };
    }>;
}
