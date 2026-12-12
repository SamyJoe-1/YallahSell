import { AuthzService } from '../authz/authz.service';
import { CacheService } from '../cache/cache.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { ApiAccessService } from '../api-access/api-access.service';
import { CustomPlatformService, type Platform } from '../custom-platform/custom-platform.service';
import { CustomPlatformHooks } from '../custom-platform/custom-platform.hooks';
import { IntegrationsService } from '../integrations/integrations.service';
export declare const TEST_COOLDOWN_SEC = 60;
export type TestKind = 'products' | 'order' | 'status';
type HeaderIn = {
    key: string;
    value: string;
};
export declare class ApiManagerService {
    private readonly db;
    private readonly cache;
    private readonly authz;
    private readonly access;
    private readonly platforms;
    readonly hooks: CustomPlatformHooks;
    private readonly integrations;
    constructor(db: CatalogPrismaService, cache: CacheService, authz: AuthzService, access: ApiAccessService, platforms: CustomPlatformService, hooks: CustomPlatformHooks, integrations: IntegrationsService);
    private isStaff;
    private keyId;
    private myStoreId;
    assertMine(me: bigint, platformId: number): Promise<void>;
    cooldown(me: bigint, kind: TestKind, scopeId: string | number): Promise<void>;
    overview(me: bigint): Promise<{
        key: import("../api-access/api-access.service").KeyRow | null;
        store: Platform | null;
    }>;
    regenerateKey(me: bigint): Promise<{
        id: string;
        key: string;
    }>;
    logs(me: bigint, page: number, perPage: number, status?: number | null): Promise<{
        rows: import("../api-access/api-access.service").LogRow[];
        pageInfo: Omit<import("../admin/admin.models").PageInfoModel, never>;
    }>;
    deleteKey(me: bigint): Promise<void>;
    saveStore(me: bigint, i: {
        name: string;
        baseUrl: string;
        headers: HeaderIn[];
    }): Promise<Platform>;
    deleteStore(me: bigint, platformId: number): Promise<void>;
    signingSecret(me: bigint, platformId: number): Promise<string>;
    feed(me: bigint, platformId: number): Promise<import("../custom-platform/custom-platform.service").Feed>;
    testProducts(me: bigint, platformId: number): Promise<{
        run: import("../custom-platform/custom-platform.service").Run;
        feed: import("../custom-platform/custom-platform.service").Feed;
    }>;
    saveFeed(me: bigint, platformId: number, i: {
        method: 'POST' | 'PUT' | 'PATCH';
        path: string;
        mapping: unknown;
    }): Promise<import("../custom-platform/custom-platform.service").Feed>;
    preview(me: bigint, platformId: number): Promise<{
        product: import("../custom-platform/custom-platform.mapping").CanonicalProduct | null;
        body: unknown;
    }>;
    runs(me: bigint, platformId: number, limit: number): Promise<import("../custom-platform/custom-platform.service").Run[]>;
    saveHook(me: bigint, platformId: number, i: {
        method: 'POST' | 'PUT' | 'PATCH';
        path: string;
    }): Promise<import("../custom-platform/custom-platform.hooks").Hook>;
    hook(me: bigint, platformId: number): Promise<import("../custom-platform/custom-platform.hooks").Hook>;
    testHook(me: bigint, platformId: number): Promise<{
        hook: import("../custom-platform/custom-platform.hooks").Hook;
        result: import("../custom-platform/custom-platform.service").SendResult;
        sent: import("../custom-platform/custom-platform.hooks").HookBody;
    }>;
    deliveries(me: bigint, platformId: number, limit: number): Promise<import("../custom-platform/custom-platform.hooks").Delivery[]>;
    sendTestOrder(me: bigint, a: {
        integrationId: string;
        token: string;
        signingSecret?: string | null;
        bodyJson: string;
    }): Promise<{
        ok: boolean;
        httpStatus: number | null;
        response: string | null;
        error: string | null;
    }>;
}
export {};
