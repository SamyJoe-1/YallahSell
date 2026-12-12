import { CacheService } from '../cache/cache.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { IntegrationsService } from './integrations.service';
import { IntegrationMarket } from './integrations.models';
export interface ConnectLightfunnelsArgs {
    grant: string;
    storeName: string;
    countryId: number;
    market: IntegrationMarket;
    feeProfileId: number;
    skuIds: string[];
    userId?: string;
}
export declare class LightfunnelsService {
    private readonly db;
    private readonly cache;
    private readonly integrations;
    private static readonly logger;
    constructor(db: CatalogPrismaService, cache: CacheService, integrations: IntegrationsService);
    private static grantKey;
    get configured(): boolean;
    handleCallback(code: string): Promise<string>;
    private stash;
    connect(args: ConnectLightfunnelsArgs, actorId: bigint): Promise<string>;
    private registerWebhook;
}
