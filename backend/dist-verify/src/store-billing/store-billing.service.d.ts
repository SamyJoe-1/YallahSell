import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { WalletWriteService } from '../wallet/wallet-write.service';
export declare const FREE_PER_DAY = 10;
export declare const DEFAULT_RATE: Prisma.Decimal;
type Plan = 'per_order' | 'monthly';
export declare function cairoDay(d?: Date): string;
export interface BillingOverview {
    plan: 'default' | Plan;
    amount: string;
    rate: string;
    nextChargeAt: Date | null;
    startedAt: Date | null;
    freePerDay: number;
    todayOrders: number;
    todayFree: number;
    monthFees: string;
    totalFees: string;
    charges: {
        id: string;
        kind: 'orders' | 'monthly';
        plan: string;
        amount: string;
        orders: number;
        freeOrders: number;
        note: string;
        createdAt: Date;
    }[];
}
export declare class StoreBillingService {
    private readonly db;
    private readonly wallet;
    private readonly log;
    private running;
    constructor(db: CatalogPrismaService, wallet: WalletWriteService);
    enqueue(merchantId: bigint, orderId: bigint): Promise<void>;
    runHourly(): Promise<{
        merchants: number;
        charged: number;
        renewed: number;
    }>;
    processQueue(): Promise<{
        merchants: number;
        charged: number;
    }>;
    private processMerchant;
    renewMonthly(): Promise<number>;
    private renewOne;
    private chargeMonthly;
    setPlan(merchantId: bigint, plan: Plan | null, amount: string | null, actorId: bigint): Promise<void>;
    overview(merchantId: bigint): Promise<BillingOverview>;
    plansFor(ids: bigint[]): Promise<Map<string, {
        plan: string;
        amount: string;
    }>>;
}
export {};
