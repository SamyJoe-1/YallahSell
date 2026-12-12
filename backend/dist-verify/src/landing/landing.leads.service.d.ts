import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { ActivityService } from '../activity/activity.service';
import { LandingPublicService } from './landing.public.service';
import { LandingLeadArgs, LandingLeadListModel } from './landing.models';
export declare class LandingLeadsService implements OnModuleInit, OnModuleDestroy {
    private readonly db;
    private readonly auth;
    private readonly cache;
    private readonly authz;
    private readonly activity;
    private readonly pub;
    private static readonly logger;
    private purgeTimer?;
    onModuleInit(): void;
    onModuleDestroy(): void;
    purgeOld(): Promise<number>;
    constructor(db: CatalogPrismaService, auth: PrismaService, cache: CacheService, authz: AuthzService, activity: ActivityService, pub: LandingPublicService);
    list(args: LandingLeadArgs, actorId: bigint): Promise<LandingLeadListModel>;
    dismiss(id: string, actorId: bigint): Promise<boolean>;
    convert(id: string, actorId: bigint): Promise<{
        orderId: string;
    }>;
    private owned;
    private toModel;
}
