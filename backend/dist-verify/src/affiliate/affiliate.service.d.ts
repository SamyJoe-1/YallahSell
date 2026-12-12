import { PrismaService } from '../prisma/prisma.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { ActivityService } from '../activity/activity.service';
import type { AffiliateProfileModel, AffiliateRateInput } from './affiliate.models';
export declare class AffiliateService {
    private readonly main;
    private readonly catalog;
    private readonly activity;
    constructor(main: PrismaService, catalog: CatalogPrismaService, activity: ActivityService);
    profile(userId: bigint): Promise<AffiliateProfileModel>;
    generateCode(userId: bigint, rawCode: string, actorId: bigint): Promise<string>;
    setRates(userId: bigint, rates: AffiliateRateInput[], actorId: bigint): Promise<number>;
    private assertUser;
}
