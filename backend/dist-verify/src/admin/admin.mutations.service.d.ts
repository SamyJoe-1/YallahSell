import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { SellRulesService } from '../pricing/sell-rules.service';
import { ActivityService } from '../activity/activity.service';
export declare class AdminMutationsService {
    private readonly db;
    private readonly prisma;
    private readonly cache;
    private readonly authz;
    private readonly storefront;
    private readonly sellRules;
    private readonly activity;
    private readonly logger;
    constructor(db: CatalogPrismaService, prisma: PrismaService, cache: CacheService, authz: AuthzService, storefront: StorefrontPublisherService, sellRules: SellRulesService, activity: ActivityService);
    private invalidateCatalog;
    updateCountryCurrency(input: {
        id: number;
        currencyCode: string;
        currencySymbol?: string;
        exchangeRate: string;
        actorId: bigint;
    }): Promise<void>;
    applyRateChanges(changes: Array<{
        countryId: number;
        currencyCode: string;
        newRate: Prisma.Decimal;
    }>, source: 'auto' | 'sync', provider: string, actorId: bigint | null): Promise<Array<{
        countryId: number;
        oldRate: string;
        newRate: string;
    }>>;
    updateCountryFees(input: {
        id: number;
        deliveryFee?: string;
        rtoFee?: string;
        callcenterFee?: string;
        actorId: bigint;
    }): Promise<void>;
    updateServiceRequest(input: {
        id: string;
        status?: string;
        note?: string;
    }): Promise<void>;
    saveTrader(input: {
        id?: number;
        name: string;
        code: string;
        active: boolean;
    }): Promise<number>;
    upsertLane(input: {
        id?: number;
        fromCountryId: number;
        toCountryId: number;
        dispatchMinDays: number;
        dispatchMaxDays: number;
        deliveryMinDays: number;
        deliveryMaxDays: number;
        active: boolean;
    }): Promise<number>;
    deleteLane(id: number): Promise<void>;
    deleteRole(id: bigint, actorId: bigint | null): Promise<void>;
    deletePermission(id: bigint, actorId: bigint | null): Promise<void>;
    setUserRoles(input: {
        userId: bigint;
        roleIds: bigint[];
        primaryRoleId?: bigint;
        actorId: bigint;
    }): Promise<void>;
}
