import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { type OrderStatus, type OrderType } from './order-status';
import { StockBandService, type StockBand } from '../notifications/stock-band.service';
import type { StagedNotification } from '../notifications/notifications.types';
import { WalletWriteService } from '../wallet/wallet-write.service';
type Tx = Prisma.TransactionClient;
export type OrderPaymentState = 'unpaid' | 'paid' | 'refunded';
export interface ApplyContext {
    id: bigint;
    epoch: number;
    type: OrderType;
    status: OrderStatus;
    merchantId: bigint;
    countryId: number;
    stockManaged: boolean;
    financeManaged: boolean;
    deductCost: boolean;
    feeFree: boolean;
    feePayerId?: bigint | null;
    payment: OrderPaymentState;
    feeProfileId: number | null;
    dropProfileId?: number | null;
    callCenterOn?: boolean;
    logisticOn?: boolean;
    primaryTotal: Prisma.Decimal;
    deliveryFee: Prisma.Decimal;
    rtoFee: Prisma.Decimal;
    callcenterFee: Prisma.Decimal;
    currencyCode: string;
    exchangeRate: Prisma.Decimal;
}
export declare function awaitsPayment(o: Pick<ApplyContext, 'status' | 'financeManaged' | 'payment'>): boolean;
export interface StockWarning {
    skuId: string;
    skuCode: string;
    remaining: number;
    band: StockBand;
}
export interface ApplyOutcome {
    staged: StagedNotification[];
    warnings: StockWarning[];
    stockMoved?: boolean;
}
export declare class OrderApplyService {
    private readonly db;
    private readonly stockBands;
    private readonly wallet;
    private static readonly logger;
    constructor(db: CatalogPrismaService, stockBands: StockBandService, wallet: WalletWriteService);
    private claimPhase;
    private readStockGate;
    private refuseDrift;
    applyStock(tx: Tx, order: ApplyContext, actorId: bigint | null, checkOnly?: boolean): Promise<ApplyOutcome>;
    restoreStock(tx: Tx, order: ApplyContext, reason: 'reset' | 'return' | 'archive', actorId: bigint | null): Promise<void>;
    accrueFee(tx: Tx, order: ApplyContext, feeKey: string): Promise<void>;
    private unitFeeProfileId;
    accrueUnitFee(tx: Tx, order: ApplyContext, feeKey: string, qty: number): Promise<void>;
    accruePerEventFee(tx: Tx, order: ApplyContext, feeKey: string): Promise<void>;
    private payerOf;
    settleFinance(tx: Tx, order: ApplyContext, actorId: bigint | null): Promise<void>;
    private resolveShipmentFees;
    private compensationRows;
    reverseFinance(tx: Tx, order: ApplyContext): Promise<void>;
    reset(tx: Tx, order: ApplyContext, resetTo: OrderStatus, actorId: bigint | null): Promise<void>;
    markPaid(tx: Tx, order: ApplyContext, actorId: bigint | null): Promise<boolean>;
    refund(tx: Tx, order: ApplyContext, actorId: bigint | null): Promise<boolean>;
    onStatusEntered(tx: Tx, order: ApplyContext, actorId: bigint | null): Promise<ApplyOutcome>;
    private projectedUnitFees;
    private withFinalPriceLift;
    refreshProjection(tx: Tx, order: ApplyContext): Promise<void>;
}
export {};
