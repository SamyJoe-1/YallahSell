import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { WalletDocTypeGql, WalletTxnKindGql, WalletTxnStatusGql, type WalletTxnBreakdownModel, type WalletTxnListArgs, type WalletTxnPaymentModel, type WalletTxnBalanceModel, type WalletTxnCorrectionDraftModel } from './wallet.models';
export interface WalletViewer {
    id: bigint;
    canViewAll: boolean;
    agencyIds?: bigint[] | null;
}
export declare class WalletService {
    private readonly db;
    private readonly cache;
    private readonly authz;
    constructor(db: CatalogPrismaService, cache: CacheService, authz: AuthzService);
    overview(viewer: WalletViewer, forUserId?: string | null): Promise<{
        pendingLocal: string;
        pendingCurrency: string;
        withdrawnLocal: string;
        withdrawnCurrency: string;
        estimatedLocal: string;
        estimatedCurrency: string;
        unpaidBase: string;
        unpaidLocal: string;
        unpaidCurrency: string;
        totalWithdrawnBase: string;
        totalWithdrawnLocal: string;
        totalWithdrawnCurrency: string;
        feesBase: string;
        feesLocal: string;
        feesCurrency: string;
        pendingBase: string;
        withdrawnBase: string;
        estimatedBase: string;
        baseCurrency: string;
        displayCurrencyCode: string | null;
        isInvoice: boolean;
        invoiceAmount: string;
        invoiceCurrency: string;
    }>;
    list(viewer: WalletViewer, args: WalletTxnListArgs): Promise<{
        rows: {
            id: string;
            kind: WalletTxnKindGql;
            docType: WalletDocTypeGql;
            label: string;
            status: WalletTxnStatusGql;
            userId: string;
            userLabel: string | null;
            orderId: string | null;
            epoch: number | null;
            grossBase: string;
            grossSrc: string | null;
            currencyCode: string | null;
            orderStatus: string | null;
            codAmount: string | null;
            primaryTotal: string | null;
            feesTotal: string | null;
            orderReference: string | null;
            codCounts: boolean;
            proofUrl: string | null;
            note: string | null;
            createdAt: Date;
            decidedAt: Date | null;
        }[];
        pageInfo: Omit<import("../admin/admin.models").PageInfoModel, never>;
    }>;
    totals(viewer: WalletViewer, args: WalletTxnListArgs): Promise<{
        currencyCode: string;
        count: number;
        cod: string;
        fees: string;
        commission: string;
        commissionBase: string;
    }[]>;
    adminList(args: WalletTxnListArgs, viewerId?: bigint | null, agency?: {
        ids: bigint[];
        token: string;
    } | null): Promise<{
        rows: {
            id: string;
            kind: WalletTxnKindGql;
            docType: WalletDocTypeGql;
            label: string;
            status: WalletTxnStatusGql;
            userId: string;
            userLabel: string | null;
            orderId: string | null;
            epoch: number | null;
            grossBase: string;
            grossSrc: string | null;
            currencyCode: string | null;
            orderStatus: string | null;
            codAmount: string | null;
            primaryTotal: string | null;
            feesTotal: string | null;
            orderReference: string | null;
            codCounts: boolean;
            proofUrl: string | null;
            note: string | null;
            createdAt: Date;
            decidedAt: Date | null;
        }[];
        pageInfo: Omit<import("../admin/admin.models").PageInfoModel, never>;
    }>;
    detail(viewer: WalletViewer, txnId: string): Promise<{
        row: {
            id: string;
            kind: WalletTxnKindGql;
            docType: WalletDocTypeGql;
            label: string;
            status: WalletTxnStatusGql;
            userId: string;
            userLabel: string | null;
            orderId: string | null;
            epoch: number | null;
            grossBase: string;
            grossSrc: string | null;
            currencyCode: string | null;
            orderStatus: string | null;
            codAmount: string | null;
            primaryTotal: string | null;
            feesTotal: string | null;
            orderReference: string | null;
            codCounts: boolean;
            proofUrl: string | null;
            note: string | null;
            createdAt: Date;
            decidedAt: Date | null;
        };
        orderStatus: string | null;
        orderType: string | null;
        countryId: number | null;
        fees: {
            feeKey: string;
            label: string;
            amount: string;
        }[];
        costLines: {
            productId: number;
            kind: string;
            qty: number;
            unitCost: string;
            lineCost: string;
        }[];
        ledger: {
            account: string;
            reason: string;
            amount: string;
            baseAmount: string;
        }[];
        breakdown: WalletTxnBreakdownModel | null;
        payment: WalletTxnPaymentModel | null;
        balance: WalletTxnBalanceModel;
        revision: number;
        replacesTxnId: string | null;
        replacedByTxnId: string | null;
        correctionDraft: WalletTxnCorrectionDraftModel | null;
    }>;
    private balanceAround;
    private paymentDetail;
    private resolveInvoiceView;
    private localViewOfTxns;
    private lifetime;
    private totalCommission;
    private totalWithdrawn;
    private totalFees;
    dispatchedCount(viewer: WalletViewer, forUserId?: string | null): Promise<number>;
    dispatched(viewer: WalletViewer, forUserId: string | null, badgesFor: (ids: bigint[]) => Promise<Map<string, {
        kind: string;
        amount: string;
    } | null>>): Promise<{
        rows: {
            orderId: string;
            currencyCode: string;
            cod: string;
            fees: string;
        }[];
        totals: {
            currencyCode: string;
            count: number;
            cod: string;
            fees: string;
        }[];
    }>;
    countries(viewer: WalletViewer, forUserId?: string | null): Promise<{
        id: number;
        code: string;
        nameEn: string;
        nameAr: string;
    }[]>;
    invalidateOverview(userId: bigint | string): Promise<void>;
    invalidateLists(): Promise<void>;
    private paymentsFor;
    feesByRow(rows: readonly {
        orderId: string | null;
        epoch: number | null;
    }[]): Promise<{
        fees: Map<string, Map<string, Prisma.Decimal>>;
        orders: Map<string, {
            cost: Prisma.Decimal;
            company: Prisma.Decimal;
            delivery: Prisma.Decimal;
            rto: Prisma.Decimal;
        }>;
    }>;
    private orderMoneyFor;
    private toRow;
    private static hydratePage;
    private static labelFor;
    private static categoryWhere;
    private static categoryFromText;
    private resolveTarget;
    private buildWhere;
}
