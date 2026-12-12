import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { ActivityService } from '../activity/activity.service';
import { AuthzService } from '../authz/authz.service';
import { SellPriceService } from './sell-price.service';
import { SellRulesService } from './sell-rules.service';
import type { CrossSellBoardModel, ProductPricingModel, SaveCrossSellInput, SaveProductPricingInput } from './pricing.models';
export declare class PricingService {
    private readonly db;
    private readonly rules;
    private readonly sellPrices;
    private readonly activity;
    private readonly authz;
    private readonly cache;
    private readonly storefront;
    constructor(db: CatalogPrismaService, rules: SellRulesService, sellPrices: SellPriceService, activity: ActivityService, authz: AuthzService, cache: CacheService, storefront: StorefrontPublisherService);
    private invalidateCatalogViews;
    private static variety;
    private static parseMoney;
    productPricing(productId: number, viewerId?: bigint | null): Promise<ProductPricingModel>;
    private merchantLabels;
    saveProductPricing(input: SaveProductPricingInput, actorId: bigint): Promise<number>;
    crossSellBoard(viewerId: bigint, sourceSkuId: bigint, merchantKey: bigint, search?: string | null, onlySelected?: boolean): Promise<CrossSellBoardModel>;
    saveCrossSell(input: SaveCrossSellInput, actorId: bigint): Promise<number>;
}
