import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { OrdersService } from '../orders/orders.service';
export declare const PAGE_SIZE = 20;
export interface OrderListQuery {
    page?: number;
    status?: string;
    statuses?: string[];
    type?: string;
    country?: string;
    city?: string;
    cancelReasonId?: number;
    reason?: string;
    extraSearch?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    dateType?: string;
}
export declare function extraObject(json: unknown): Record<string, string>;
export declare class ApiAccessDataService {
    private readonly db;
    private readonly cache;
    private readonly orders;
    private readonly logger;
    constructor(db: CatalogPrismaService, cache: CacheService, orders: OrdersService);
    private resolvePlace;
    private splitExtra;
    listOrders(merchantId: bigint, q: OrderListQuery): Promise<{
        data: {
            id: string;
            reference: string | null;
            type: import("../prisma/catalog/generated").$Enums.OrderType;
            status: import("../prisma/catalog/generated").$Enums.OrderStatus;
            countryId: number;
            currency: string;
            client: {
                name: string;
                phone: string;
            };
            firstProduct: string | null;
            total: string;
            payment: import("../prisma/catalog/generated").$Enums.OrderPayment;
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
    findOrder(merchantId: bigint, by: {
        id?: string;
        reference?: string;
    }): Promise<{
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
            statusHistory: FlowEntry[];
            createdAt: string | null;
            updatedAt: string | null;
        };
    }>;
    private shipment;
    private statusHistory;
    productBySku(merchantId: bigint, sku: string, source: 'marketplace' | 'own'): Promise<{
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
    private hit;
    operationalFees(): Promise<{
        data: Record<string, unknown>;
    }>;
    marketplace(merchantId: bigint, f: {
        source: 'marketplace' | 'own';
        country?: string;
        search?: string;
        page: number;
    }): Promise<{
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
export interface CarrierEvent {
    status: string;
    at: string;
    reason: string | null;
    proofUrl: string | null;
}
export interface FlowEntry {
    status: string;
    kind: string;
    label: string;
    at: string | null;
    reason?: string | null;
    proofUrl?: string | null;
}
