import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { FEE_OPTIONS } from './fee-options';
import { ProfileFeeModel, ProfileOperation, SaveProfileFeeInput } from './finance.models';
export declare class FinanceService {
    private readonly db;
    private readonly cache;
    private readonly activity;
    private static readonly logger;
    private static readonly KEY;
    private static readonly TTL_SEC;
    constructor(db: CatalogPrismaService, cache: CacheService, activity: ActivityService);
    all(): Promise<ProfileFeeModel[]>;
    list(filter?: {
        countryId?: number | null;
        operation?: ProfileOperation | null;
        operations?: ProfileOperation[] | null;
        public?: boolean | null;
        search?: string | null;
        includeAgency?: boolean | null;
    }): Promise<ProfileFeeModel[]>;
    listForAgency(agencyId: bigint): Promise<ProfileFeeModel[]>;
    byId(id: number): Promise<ProfileFeeModel>;
    private load;
    private readLines;
    options(): typeof FEE_OPTIONS;
    save(input: SaveProfileFeeInput, actorId: bigint | null): Promise<string>;
    remove(id: number, actorId: bigint | null): Promise<boolean>;
    private buildDetails;
    private operationLabel;
    private invalidate;
    private diff;
}
