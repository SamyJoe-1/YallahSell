import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { AdminActivityArgs } from './admin.args';
import { AdminActivityPageModel } from './admin.models';
export declare class AdminActivityService {
    private readonly catalog;
    private readonly cache;
    private readonly authz;
    private readonly logger;
    private static readonly TTL_SEC;
    private static readonly ACTOR_TTL_SEC;
    private static readonly ACTOR_TAKE;
    private static readonly SORTS;
    constructor(catalog: CatalogPrismaService, cache: CacheService, authz: AuthzService);
    private canSeeName;
    actorOptions(search?: string | null, viewerId?: bigint | null): Promise<Array<{
        id: string;
        label: string;
    }>>;
    list(args: AdminActivityArgs, viewerId?: bigint | null): Promise<AdminActivityPageModel>;
    private load;
}
