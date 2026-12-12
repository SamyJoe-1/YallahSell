import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { WalletService } from './wallet.service';
import { ReferralIndexService } from './referral-index.service';
import { type JournalEntry } from './wallet-journal';
type Tx = Prisma.TransactionClient;
export interface WalletApplyCtx {
    id: bigint;
    epoch: number;
    merchantId: bigint;
    currencyCode: string;
}
export declare class WalletWriteService {
    private readonly db;
    private readonly cache;
    private readonly activity;
    private readonly wallet;
    private readonly referrals;
    constructor(db: CatalogPrismaService, cache: CacheService, activity: ActivityService, wallet: WalletService, referrals: ReferralIndexService);
    onSettled(tx: Tx, order: WalletApplyCtx): Promise<void>;
    onAgencyFee(tx: Tx, order: WalletApplyCtx, payerId: bigint): Promise<void>;
    onReversed(tx: Tx, order: WalletApplyCtx): Promise<void>;
    onCommission(tx: Tx, order: WalletApplyCtx & {
        countryId: number;
        exchangeRate: Prisma.Decimal;
    }): Promise<void>;
    isReferredMerchant(merchantId: bigint): Promise<boolean>;
    assertRefundable(tx: Tx, order: WalletApplyCtx): Promise<void>;
    onRefunded(tx: Tx, order: WalletApplyCtx, feesBase: Prisma.Decimal, feesSrc: Prisma.Decimal, actorId: bigint | null): Promise<void>;
    applyInvoicePayout(tx: Tx, p: {
        userId: bigint;
        amountBase: Prisma.Decimal;
        amountSrc: Prisma.Decimal;
        currencyCode: string;
        note: string;
    }): Promise<bigint>;
    applyWithdrawal(tx: Tx, p: {
        userId: bigint;
        amountBase: Prisma.Decimal;
        amountSrc: Prisma.Decimal;
        currencyCode: string;
        note: string;
    }): Promise<bigint>;
    chargeStoreFee(tx: Tx, p: {
        userId: bigint;
        amountBase: Prisma.Decimal;
        note: string;
    }): Promise<bigint>;
    afterStoreFee(userId: bigint): Promise<void>;
    setTxnStatus(txnId: bigint, next: 'approved' | 'pending' | 'rejected', actorId: bigint, note: string | null): Promise<{
        userId: bigint;
    }>;
    deleteTxn(txnId: bigint, actorId: bigint): Promise<{
        userId: bigint;
    }>;
    purgeExpired(days?: number): Promise<number>;
    bucketDelta(status: string, amount: Prisma.Decimal): {
        pending?: Prisma.Decimal;
        withdrawn?: Prisma.Decimal;
    };
    applyRollupDelta(tx: Tx, userId: bigint, d: {
        pending?: Prisma.Decimal;
        withdrawn?: Prisma.Decimal;
    }, journal: JournalEntry): Promise<void>;
}
export {};
