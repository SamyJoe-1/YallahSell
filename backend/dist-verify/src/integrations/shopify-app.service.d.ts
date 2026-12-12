import { CacheService } from '../cache/cache.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { IntegrationsService } from './integrations.service';
import { IntegrationMarket } from './integrations.models';
export declare const SHOPIFY_API_VERSION = "2026-10";
export interface ConnectShopifyAppArgs {
    grant: string;
    storeName: string;
    countryId: number;
    market: IntegrationMarket;
    feeProfileId: number;
    skuIds: string[];
}
export declare function normalizeShop(raw: unknown): string | null;
export declare class ShopifyAppService {
    private readonly db;
    private readonly cache;
    private readonly integrations;
    private static readonly logger;
    constructor(db: CatalogPrismaService, cache: CacheService, integrations: IntegrationsService);
    get configured(): boolean;
    private get clientId();
    private get clientSecret();
    private get scopes();
    private static stateKey;
    private static grantKey;
    installUrl(shopRaw: unknown): Promise<string | null>;
    verifyQueryHmac(rawQuery: string): boolean;
    handleCallback(rawQuery: string, query: Record<string, unknown>): Promise<string>;
    private tokenRequest;
    private stash;
    connect(args: ConnectShopifyAppArgs, actorId: bigint): Promise<string>;
    private subscribe;
    accessToken(shopifyRowId: number): Promise<string>;
    verifyWebhookHmac(header: string | undefined, raw: Buffer): boolean;
    handleCompliance(topic: string | undefined, raw: Buffer): Promise<void>;
}
