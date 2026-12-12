import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { GeoService } from '../geo/geo.service';
import { OrderCreateService } from '../orders/order-create.service';
import { OrderItemsService } from '../orders/order-items.service';
import type { OrderType } from '../orders/order-status';
import { LandingFunnelService } from './landing.funnel.service';
import { StoreBillingService } from '../store-billing/store-billing.service';
import { LandingGuardService, type Visitor } from './landing.guard.service';
import { LandingOrderInput, LandingOrderResultModel, LandingPublicModel } from './landing.models';
export declare class LandingPublicService {
    private readonly db;
    private readonly cache;
    private readonly geo;
    private readonly orders;
    private readonly items;
    private readonly storefront;
    private readonly funnel;
    private readonly guard;
    private readonly billing;
    private static readonly logger;
    private static readonly NS;
    private static readonly TTL;
    private static readonly WINDOW_SEC;
    private static readonly MAX_PER_PAGE;
    private static readonly CLAIM_RETRIES;
    private static readonly CLAIM_WAIT_MS;
    constructor(db: CatalogPrismaService, cache: CacheService, geo: GeoService, orders: OrderCreateService, items: OrderItemsService, storefront: StorefrontPublisherService, funnel: LandingFunnelService, guard: LandingGuardService, billing: StoreBillingService);
    page(slug: string): Promise<LandingPublicModel | null>;
    private compose;
    submitOrder(input: LandingOrderInput, visitor: Visitor): Promise<LandingOrderResultModel>;
    placeOrder(input: LandingOrderInput, opts?: {
        quota: boolean;
        visitor?: Visitor | null;
        whatsapp?: string | null;
    }): Promise<LandingOrderResultModel>;
    resolveLine(pageId: string, code: string): Promise<{
        skuId: bigint;
        price: Prisma.Decimal;
    }>;
    orderTypeFor(market: string, feeProfileId: number | null): Promise<OrderType>;
    resolveCity(countryId: number, name: string, locale: string): Promise<bigint>;
    claim(key: string, pageId: string): Promise<LandingOrderResultModel | null>;
    rateLimit(pageId: string): Promise<void>;
}
