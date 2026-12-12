import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { AgencySubscriptionModel, AgencySubscriptionPage, AgencySubscriptionsArgs, DecideSubscriptionChargeInput, SaveAgencySubscriptionInput, SubmitSubscriptionPaymentInput, SubscriptionChargeModel, SubscriptionChargePage } from './subscriptions.models';
export declare const SUBS_NS = "subs";
export declare class SubscriptionsService {
    private readonly db;
    private readonly auth;
    private readonly cache;
    private readonly activity;
    private readonly notifications;
    private static readonly ADMIN_TTL;
    private static readonly MINE_TTL;
    constructor(db: CatalogPrismaService, auth: PrismaService, cache: CacheService, activity: ActivityService, notifications: NotificationsService);
    today(): string;
    private static charge;
    private static base;
    private derive;
    private labels;
    list(args: AgencySubscriptionsArgs): Promise<AgencySubscriptionPage>;
    history(subscriptionId: bigint, page: number, perPage: number, agencyOnly: bigint | null): Promise<SubscriptionChargePage>;
    mine(agencyId: bigint): Promise<AgencySubscriptionModel | null>;
    save(input: SaveAgencySubscriptionInput, actorId: bigint): Promise<string>;
    close(id: bigint, note: string | null, actorId: bigint): Promise<boolean>;
    decide(input: DecideSubscriptionChargeInput, actorId: bigint): Promise<SubscriptionChargeModel>;
    recordPayment(subscriptionId: bigint, note: string | null, newExpiresAt: string | null, actorId: bigint): Promise<boolean>;
    submit(agencyId: bigint, input: SubmitSubscriptionPaymentInput): Promise<SubscriptionChargeModel>;
    runDaily(): Promise<{
        charges: number;
        notified: number;
    }>;
    private lockSub;
    private afterWrite;
}
