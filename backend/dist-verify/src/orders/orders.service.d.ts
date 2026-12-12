import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { DatePreset, SortDir } from '../admin/admin.args';
import { type OrderStatus, type OrderType } from './order-status';
import { OrderMoneyRollupService } from './order-money-rollup.service';
import { type LiftFeeRates } from './lift-fees';
import { SellPriceService } from '../pricing/sell-price.service';
export type OrderDateField = 'created' | 'updated' | 'confirmed' | 'assigned' | 'delivered' | 'cancelled';
export interface OrderListFilter {
    status?: OrderStatus | null;
    statuses?: OrderStatus[] | null;
    type?: OrderType | null;
    types?: OrderType[] | null;
    countryId?: number | null;
    cityId?: string | null;
    merchantId?: string | null;
    merchantIds?: string[] | null;
    agentId?: string | null;
    unassigned?: boolean | null;
    cancelReasonId?: number | null;
    cancelReasonLike?: string | null;
    extraKey?: string | null;
    extraValue?: string | null;
    productIds?: number[] | null;
    skuIds?: string[] | null;
    callCount?: string | null;
    payment?: 'paid' | 'unpaid' | 'refunded' | string | null;
    search?: string | null;
    ids?: string[] | null;
    page?: number | null;
    perPage?: number | null;
    sort?: string | null;
    dir?: SortDir | 'asc' | 'desc' | null;
    failedShipping?: boolean | null;
    dateField?: OrderDateField | null;
    datePreset?: DatePreset | null;
    dateFrom?: string | null;
    dateTo?: string | null;
}
export interface ColdScope {
    mode: 'only' | 'exclude';
    ids: bigint[];
}
export interface ShipFailure {
    m: string;
    at: string;
    s: string;
}
export interface Viewer {
    id: bigint;
    canViewAll: boolean;
    agency?: {
        ids: bigint[];
        token: string;
    } | null;
    cold?: ColdScope | null;
}
export declare class OrdersService {
    private readonly db;
    private readonly cache;
    private readonly sellPrices;
    private readonly rollup;
    private readonly log;
    constructor(db: CatalogPrismaService, cache: CacheService, sellPrices: SellPriceService, rollup: OrderMoneyRollupService);
    private scopeFor;
    assertVisible(viewer: Viewer, id: bigint): Promise<void>;
    private static merchantSet;
    private static coldClause;
    private whereFor;
    private static extraClause;
    private static callCountClause;
    private static itemsClause;
    private static digitTermClause;
    private awbOrderIds;
    private failedShippingIds;
    shipFailuresFor(orderIds: bigint[]): Promise<Map<string, ShipFailure>>;
    invalidateShipFail(orderId: bigint): Promise<void>;
    private prefixMap;
    private static prefixOf;
    private decoratedIdClauses;
    private static readonly MAX_SEARCH_TOKENS;
    private static searchClause;
    private static dateClause;
    static nationalDigits(raw: string): string;
    private signature;
    failedShippingCount(viewer: Viewer): Promise<number>;
    list(viewer: Viewer, f: OrderListFilter): Promise<{
        rows: {
            finalRequestId: string | null;
            profitKind: "fees" | "estimated" | "actual" | null;
            profitAmount: string | null;
            payment: import("../prisma/catalog/generated").$Enums.OrderPayment;
            id: string;
            currencySymbol: string;
            merchantId: string;
            clientPhoneCode: string;
            agentId: string | null;
            dispatchStage: import("../prisma/catalog/generated").$Enums.OrderDispatchStage | null;
            grandTotal: string;
            payableTotal: string;
            integrationId: string | null;
            firstProductEn: string | null;
            firstProductAr: string | null;
            createdAt: string;
            updatedAt: string;
            assignedAt: string | null;
            idPrefix: string | null;
            idSuffix: string | null;
            finishedAt: string | null;
            type: import("../prisma/catalog/generated").$Enums.OrderType;
            status: import("../prisma/catalog/generated").$Enums.OrderStatus;
            currencyCode: string;
            countryId: number;
            reference: string | null;
            stockManaged: boolean;
            financeManaged: boolean;
            clientName: string;
            clientPhone: string;
            finalTotal: Prisma.Decimal | null;
            callAttempts: number;
            noAnswerStreak: number;
        }[];
        pageInfo: Omit<import("../admin/admin.models").PageInfoModel, never>;
    }>;
    qsInfoFor(orderIds: bigint[]): Promise<Map<string, {
        awb: string | null;
        sub: string | null;
    }>>;
    invalidateQs(...orderIds: bigint[]): Promise<void>;
    invalidateAwbWrite(orderId: bigint): Promise<void>;
    invalidateQsByShipment(shipmentId: bigint): Promise<void>;
    qsAwbFor(orderId: bigint): Promise<string | null>;
    exportPage(viewer: Viewer, f: OrderListFilter, page: number, perPage: number): Promise<{
        consumed: number;
        rows: {
            lineKind: string;
            sku: string;
            pieces: number;
            unitPrice: string;
            product: string;
            productId: string;
            productThumb: string | undefined;
            id: string;
            reference: string;
            awb: string;
            type: import("../prisma/catalog/generated").$Enums.OrderType;
            status: import("../prisma/catalog/generated").$Enums.OrderStatus;
            dispatchStage: string;
            country: string;
            currencyCode: string;
            merchantId: string;
            agentId: string | null;
            assignedAt: string | null;
            clientName: string;
            clientPhone: string;
            mobile: string;
            clientPhoneAlt: string;
            clientEmail: string;
            clientCity: string;
            clientAddress: string;
            area: string;
            paymentType: string;
            weight: string;
            itemCount: number;
            primaryTotal: string;
            liftTotal: string;
            grandTotal: string;
            payableTotal: string;
            deliveryFee: string;
            rtoFee: string;
            callAttempts: number;
            noAnswerStreak: number;
            cancelReason: string;
            confirmedAt: string | null;
            deliveredAt: string | null;
            cancelledAt: string | null;
            createdAt: string;
            updatedAt: string;
        }[];
        total: number;
    }>;
    counts(viewer: Viewer, f: OrderListFilter): Promise<{
        status: "pending" | "delivered" | "returned" | "confirmed" | "cancelled" | "processing" | "no_answer" | "duplicated" | "wfd" | "dip" | "delayed";
        count: number;
    }[]>;
    private rollupScope;
    moneySummary(viewer: Viewer, f: OrderListFilter): Promise<import("./order-money-summary").MoneySummary>;
    private moneyFromRollup;
    private currencySymbols;
    private moneyLive;
    countriesWithOrders(viewer: Viewer): Promise<number[]>;
    agentOptions(): Promise<Array<{
        id: string;
        label: string;
    }>>;
    isAssignableAgent(agentId: bigint): Promise<boolean>;
    neighbors(viewer: Viewer, id: bigint): Promise<{
        prevId: string | null;
        nextId: string | null;
    }>;
    private static optLimit;
    marketerOptions(search?: string | null, limit?: number | null, canViewPii?: boolean, agency?: {
        id: bigint;
        token: string;
    } | null): Promise<Array<{
        id: string;
        label: string;
    }>>;
    productOptions(search?: string | null, limit?: number | null): Promise<Array<{
        productId: number;
        titleEn: string;
        titleAr: string;
        thumbnail: string | null;
    }>>;
    skuOptions(search?: string | null, limit?: number | null): Promise<Array<{
        skuId: string;
        code: string;
        titleEn: string;
        titleAr: string;
        variety: string | null;
    }>>;
    quickSearch(viewer: Viewer, termRaw: string): Promise<{
        orders: Array<{
            id: string;
            clientName: string;
            phone: string | null;
            thumbnail: string | null;
        }>;
        products: Array<{
            id: string;
            titleEn: string;
            titleAr: string;
            slug: string;
            thumbnail: string | null;
            price: string | null;
        }>;
    }>;
    private static readonly QUICK_LIMIT;
    private static quickPlan;
    private static skuVariety;
    private itemOfferability;
    private dropLiftRates;
    private estimateShipmentFees;
    finBadgesFor(orderIds: bigint[]): Promise<Map<string, {
        kind: 'estimated' | 'actual' | 'fees';
        amount: string;
    } | null>>;
    estimatedFeesFor(order: {
        feeProfileId: number | null;
        financeManaged: boolean;
        epoch: number;
        items: Array<{
            kind: string;
            qty: number;
        }>;
        fees?: Array<{
            feeKey: string;
            epoch: number;
            amount: Prisma.Decimal;
        }>;
        feeFree?: boolean;
    }, status: string): Promise<{
        lines: Array<{
            feeKey: string;
            label: string;
            amount: string;
        }>;
        paymentOn: boolean;
    }>;
    private orderDocDeps;
    detail(viewer: Viewer, id: bigint): Promise<{
        order: {
            currencySymbol: string;
            countryName: string | null;
            liftFeeRates: LiftFeeRates | null;
            estimatedDeliveryFee: string | null;
            estimatedCallcenterFee: string | null;
            items: {
                priceEditable: boolean;
                canUpsell: boolean;
                canCrossSell: boolean;
                upsellPrice: string | null;
                primaryMinPrice: string | null;
                primaryPickerPrice: string | null;
                sku: {
                    products: {
                        titleAr: string;
                        titleEn: string;
                        thumbnail: string | null;
                    };
                    skuList: {
                        code: string;
                    };
                    varietyJson: string | null;
                };
                kind: import("../prisma/catalog/generated").$Enums.OrderItemKind;
                id: bigint;
                createdAt: Date;
                updatedAt: Date;
                productId: number;
                skuId: bigint;
                unitPrice: Prisma.Decimal | null;
                merchantKey: bigint;
                orderId: bigint;
                qty: number;
                unitCost: Prisma.Decimal;
                rateBp: number;
                lineTotal: Prisma.Decimal;
            }[];
            agentLabels: Record<string, string>;
            __deps: string;
            idPrefix: string | null;
            idSuffix: string | null;
            integration: {
                shopify: {
                    storeName: string;
                    storefrontUrl: string | null;
                    shopDomain: string | null;
                } | null;
                type: import("../prisma/catalog/generated").$Enums.IntegrationType;
                id: string;
                label: string | null;
                custom: {
                    platformName: string;
                    platformUrl: string | null;
                } | null;
                feeProfileId: number;
                easyOrder: {
                    storeName: string;
                    storefrontUrl: string | null;
                    shopDomain: string | null;
                } | null;
                googleSheet: {
                    sheetName: string | null;
                } | null;
            } | null;
            area: {
                id: bigint;
                nameAr: string;
                nameEn: string;
            } | null;
            city: {
                id: bigint;
                nameAr: string;
                nameEn: string;
            } | null;
            fees: {
                id: bigint;
                createdAt: Date;
                label: string;
                amount: Prisma.Decimal;
                epoch: number;
                orderId: bigint;
                feeKey: string;
            }[];
            contacts: {
                result: import("../prisma/catalog/generated").$Enums.OrderContactResult;
                id: bigint;
                createdAt: Date;
                note: string | null;
                occurredAt: Date;
                agentId: bigint | null;
                epoch: number;
                orderId: bigint;
                channel: import("../prisma/catalog/generated").$Enums.OrderContactChannel;
            }[];
            cancelReason: {
                type: number;
                id: number;
                createdAt: Date | null;
                updatedAt: Date | null;
                deletedAt: Date | null;
                deletedBy: bigint | null;
                deletedBatch: string | null;
                active: boolean;
                sortOrder: number;
                content: string;
            } | null;
            type: import("../prisma/catalog/generated").$Enums.OrderType;
            id: bigint;
            createdAt: Date;
            updatedAt: Date;
            deletedAt: Date | null;
            deletedBy: bigint | null;
            deletedBatch: string | null;
            status: import("../prisma/catalog/generated").$Enums.OrderStatus;
            merchantId: bigint;
            currencyCode: string;
            countryId: number;
            exchangeRate: Prisma.Decimal;
            deliveryFee: Prisma.Decimal;
            rtoFee: Prisma.Decimal;
            callcenterFee: Prisma.Decimal;
            merchantKey: bigint;
            agentId: bigint | null;
            reference: string | null;
            dispatchStage: import("../prisma/catalog/generated").$Enums.OrderDispatchStage | null;
            assignedAt: Date | null;
            feeProfileId: number | null;
            dropProfileId: number | null;
            callCenterOn: boolean;
            logisticOn: boolean;
            integrationId: string | null;
            landingPageId: string | null;
            extraJson: Prisma.JsonValue | null;
            stockManaged: boolean;
            financeManaged: boolean;
            deductCost: boolean;
            feeFree: boolean;
            feePayerId: bigint | null;
            epoch: number;
            clientId: bigint | null;
            clientName: string;
            clientPhone: string;
            clientPhoneCode: string;
            clientPhoneE164: string;
            clientPhoneAlt: string | null;
            clientEmail: string | null;
            clientCityId: bigint | null;
            clientAreaId: bigint | null;
            clientNationalAddress: string | null;
            clientCity: string | null;
            clientAddress: string | null;
            clientLat: Prisma.Decimal | null;
            clientLng: Prisma.Decimal | null;
            clientNote: string | null;
            openPhoneKey: string | null;
            primaryTotal: Prisma.Decimal;
            liftTotal: Prisma.Decimal;
            grandTotal: Prisma.Decimal;
            finalTotal: Prisma.Decimal | null;
            primaryCostTotal: Prisma.Decimal;
            liftCostTotal: Prisma.Decimal;
            freeGiftCost: Prisma.Decimal;
            liftSplitBp: number;
            marketerPrimaryNet: Prisma.Decimal | null;
            marketerLiftNet: Prisma.Decimal | null;
            companyLiftNet: Prisma.Decimal | null;
            projectedPayoutBase: Prisma.Decimal | null;
            feesTotal: Prisma.Decimal | null;
            callAttempts: number;
            noAnswerStreak: number;
            cancelReasonId: number | null;
            delayedTo: Date | null;
            stockAppliedAt: Date | null;
            financeSettledAt: Date | null;
            payment: import("../prisma/catalog/generated").$Enums.OrderPayment;
            confirmedAt: Date | null;
            handledAt: Date | null;
            wfdAt: Date | null;
            shipHandledAt: Date | null;
            dipAt: Date | null;
            deliveredAt: Date | null;
            cancelledAt: Date | null;
            returnedAt: Date | null;
            paidAt: Date | null;
            closedAt: Date | null;
        };
        type: "drop_shipping" | "call_center" | "logistic" | "full_operation";
        status: "pending" | "delivered" | "returned" | "confirmed" | "cancelled" | "processing" | "no_answer" | "duplicated" | "wfd" | "dip" | "delayed";
        totals: import("./order-money").Totals;
        projected: import("./order-money").Settlement;
        nextStatuses: readonly ("pending" | "delivered" | "returned" | "confirmed" | "cancelled" | "processing" | "no_answer" | "duplicated" | "wfd" | "dip" | "delayed")[];
        itemsEditable: boolean;
        canBackToPending: boolean;
        dispatchStage: import("../prisma/catalog/generated").$Enums.OrderDispatchStage | null;
        dispatchStageLabelKey: string | null;
        nextDispatchStages: readonly ("ready" | "label_created" | "preparing")[];
        settled: boolean;
        payment: "refunded" | "unpaid" | "paid";
        awaitingPayment: boolean;
    }>;
    activity(id: bigint, limit?: number): Promise<{
        id: string;
        occurredAt: string;
        actorId: string | null;
        actorLabel: string | null;
        action: string;
        summary: string | null;
        diffJson: string | null;
    }[]>;
    statusFlowRows(id: bigint, limit?: number): Promise<{
        occurredAt: Date;
        actorLabel: string | null;
        action: string;
        summary: string | null;
        diffJson: string | null;
    }[]>;
    cancelReasons(): Promise<{
        id: number;
        content: string;
    }[]>;
    deletePreview(viewer: Viewer, ids: bigint[]): Promise<{
        archivable: number;
        blockers: {
            id: string;
            reason: string;
        }[];
        links: {
            label: string;
            count: number;
        }[];
    }>;
}
