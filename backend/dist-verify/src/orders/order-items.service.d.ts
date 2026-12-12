import { OrderMoneyRollupService } from './order-money-rollup.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { ActivityService } from '../activity/activity.service';
import { CacheService } from '../cache/cache.service';
import { ActorLabelService } from './actor-label.service';
import { OrderMutationsService } from './order-mutations.service';
import { SellPriceService } from '../pricing/sell-price.service';
import { SellRulesService } from '../pricing/sell-rules.service';
type Kind = 'primary' | 'up_sell' | 'cross_sell' | 'free_gift';
export interface AddItemInput {
    orderId: bigint;
    skuId: bigint;
    kind: Kind;
    qty: number;
    unitPrice?: string | null;
    canEditPrice?: boolean;
}
export declare class OrderItemsService {
    private readonly db;
    private readonly mutations;
    private readonly activity;
    private readonly cache;
    private readonly actorLabels;
    private readonly sellPrices;
    private readonly sellRules;
    private readonly rollup;
    constructor(db: CatalogPrismaService, mutations: OrderMutationsService, activity: ActivityService, cache: CacheService, actorLabels: ActorLabelService, sellPrices: SellPriceService, sellRules: SellRulesService, rollup: OrderMoneyRollupService);
    private recompute;
    private repricePrimary;
    private openOrder;
    private resolveSku;
    private vetOverride;
    addItem(input: AddItemInput, actorId: bigint): Promise<void>;
    updateItem(itemId: bigint, patch: {
        qty?: number | null;
        unitPrice?: string | null;
        canEditPrice?: boolean;
    }, actorId: bigint): Promise<void>;
    removeItem(itemId: bigint, actorId: bigint): Promise<void>;
    setPrimaryTotal(orderId: bigint, total: string, actorId: bigint): Promise<void>;
    setFinalTotal(orderId: bigint, total: string | null, actorId: bigint): Promise<void>;
    applyFinalTotal(tx: Prisma.TransactionClient, orderId: bigint, total: string | null, actorId: bigint, actorLabel: string | null): Promise<void>;
    afterFinalTotalChange(orderId: bigint): Promise<void>;
    crossSellOptions(orderId: bigint): Promise<{
        targetProductId: number;
        target: {
            id: number;
            slug: string;
            titleEn: string;
        };
    }[]>;
    freeGiftOptions(): Promise<{
        target: {
            id: number;
            slug: string;
            titleEn: string;
        };
        targetProductId: number;
    }[]>;
}
export {};
