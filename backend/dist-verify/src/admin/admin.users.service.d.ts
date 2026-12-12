import { PrismaService } from '../prisma/prisma.service';
import { AuthzService } from '../authz/authz.service';
import { AdminCountService } from './admin.count.service';
import { AdminReadCacheService } from './admin.read-cache.service';
import { CacheService } from '../cache/cache.service';
import { AdminUsersArgs } from './admin.args';
import { AdminUserPageModel, AdminUserRowModel } from './admin.models';
export declare class AdminUsersService {
    private readonly prisma;
    private readonly authz;
    private readonly counts;
    private readonly reads;
    private readonly cache;
    private readonly logger;
    constructor(prisma: PrismaService, authz: AuthzService, counts: AdminCountService, reads: AdminReadCacheService, cache: CacheService);
    accountManagerOptions(): Promise<Array<{
        id: string;
        label: string;
    }>>;
    isAssignableAccountManager(id: bigint): Promise<boolean>;
    private managerLabelMap;
    private static readonly SORTS;
    list(args: AdminUsersArgs, viewerId: bigint): Promise<AdminUserPageModel>;
    one(id: bigint, viewerId: bigint): Promise<AdminUserRowModel>;
    private static readonly ROW_SELECT;
    private toRow;
    permissionOverrides(userId: bigint): Promise<string[]>;
    private static bulkIdList;
    private buildWhere;
}
