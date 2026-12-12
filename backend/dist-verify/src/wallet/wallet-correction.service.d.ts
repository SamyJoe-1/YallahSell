import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { WalletService } from './wallet.service';
import { WalletWriteService } from './wallet-write.service';
import { type CorrectionFee, type CorrectedBreakdown } from './wallet-correction.calc';
export interface CorrectionInput {
    txnId: string;
    note?: string | null;
    primaryTotal?: string | null;
    primaryCostTotal?: string | null;
    deliveryLegFee?: string | null;
    callcenterFee?: string | null;
    rtoFee?: string | null;
    primaryOther?: string | null;
    liftTotal?: string | null;
    liftCostTotal?: string | null;
    freeGiftCost?: string | null;
    liftOther?: string | null;
    costLines?: {
        productId: number;
        kind: string;
        qty: number;
        unitCost: string;
    }[] | null;
    fees?: CorrectionFee[] | null;
    amountSrc?: string | null;
}
export interface CorrectionPreview {
    breakdown: CorrectedBreakdown | null;
    costLines: {
        productId: number;
        kind: string;
        qty: number;
        unitCost: string;
        lineCost: string;
    }[];
    fees: CorrectionFee[];
    currencyCode: string | null;
    grossSrc: string | null;
    grossBase: string;
    deltaSrc: string | null;
    deltaBase: string;
    affects: 'withdrawn' | 'pending';
    balanceBeforeBase: string;
    balanceAfterBase: string;
}
export declare class WalletCorrectionService {
    private readonly db;
    private readonly cache;
    private readonly activity;
    private readonly write;
    private readonly wallet;
    constructor(db: CatalogPrismaService, cache: CacheService, activity: ActivityService, write: WalletWriteService, wallet: WalletService);
    preview(input: CorrectionInput): Promise<CorrectionPreview>;
    correct(input: CorrectionInput, actorId: bigint): Promise<{
        newTxnId: bigint;
        userId: bigint;
    }>;
    private parseId;
    private load;
    private money;
    private rateFor;
    private compute;
    private assertNonZero;
    private toPreview;
}
