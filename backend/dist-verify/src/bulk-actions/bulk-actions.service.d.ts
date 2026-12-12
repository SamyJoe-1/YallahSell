import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { ActivityService } from '../activity/activity.service';
import { SellPriceService } from '../pricing/sell-price.service';
import { SellRulesService } from '../pricing/sell-rules.service';
import { StockBandService } from '../notifications/stock-band.service';
import { PerishableService } from '../perishable/perishable.service';
import { AuthzService } from '../authz/authz.service';
import { type BulkAction, type BulkMarket } from './bulk-actions.constants';
import type { BulkActionResultModel, BulkActionRowInput } from './bulk-actions.models';
export declare class BulkActionsService {
    private readonly db;
    private readonly cache;
    private readonly storefront;
    private readonly activity;
    private readonly sellPrices;
    private readonly rules;
    private readonly stockBands;
    private readonly authz;
    private readonly perishable;
    private readonly logger;
    constructor(db: CatalogPrismaService, cache: CacheService, storefront: StorefrontPublisherService, activity: ActivityService, sellPrices: SellPriceService, rules: SellRulesService, stockBands: StockBandService, authz: AuthzService, perishable: PerishableService);
    merchants(search: string | null, canViewPii: boolean): Promise<Array<{
        id: string;
        label: string;
    }>>;
    run(input: {
        action: BulkAction;
        markets: BulkMarket[];
        merchantId?: string | null;
        rows: BulkActionRowInput[];
    }, actorId: bigint | null): Promise<BulkActionResultModel>;
    private applyRow;
    private targetsFor;
    private applyStock;
    private applyPrice;
    private applyStatus;
    private afterChunk;
}
