import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { OrderCreateService } from '../orders/order-create.service';
import { OrderItemsService } from '../orders/order-items.service';
import { LandingPublicService } from './landing.public.service';
import { LandingFunnelService } from './landing.funnel.service';
import { StoreBillingService } from '../store-billing/store-billing.service';
import { LandingGuardService, type Visitor } from './landing.guard.service';
import type { StoreOrderInput, StoreOrderResultModel } from './landing.store.models';
export declare class LandingStoreCheckoutService {
    private readonly db;
    private readonly cache;
    private readonly orders;
    private readonly items;
    private readonly pub;
    private readonly funnel;
    private readonly guard;
    private readonly billing;
    constructor(db: CatalogPrismaService, cache: CacheService, orders: OrderCreateService, items: OrderItemsService, pub: LandingPublicService, funnel: LandingFunnelService, guard: LandingGuardService, billing: StoreBillingService);
    submit(input: StoreOrderInput, visitor: Visitor): Promise<StoreOrderResultModel>;
}
