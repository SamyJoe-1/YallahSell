import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { ActivityService } from '../activity/activity.service';
import { SellRulesService } from './sell-rules.service';
import type { MarginProfileModel, SaveMarginProfileInput } from './margin-profile.models';
export declare class MarginProfileService {
    private readonly db;
    private readonly rules;
    private readonly activity;
    constructor(db: CatalogPrismaService, rules: SellRulesService, activity: ActivityService);
    private static readonly COUNTRY_SELECT;
    list(filter?: {
        countryId?: number | null;
        search?: string | null;
    }): Promise<MarginProfileModel[]>;
    listForAgency(agencyId: bigint): Promise<MarginProfileModel[]>;
    byId(id: number): Promise<MarginProfileModel>;
    private labels;
    private static toModel;
    private static amount;
    private static primaryMargin;
    save(input: SaveMarginProfileInput, actorId: bigint | null): Promise<string>;
    remove(id: number, actorId: bigint | null): Promise<boolean>;
}
