import { PrismaService } from '../prisma/prisma.service';
import { AdminPermissionsArgs, AdminRolesArgs } from './admin.args';
import { AdminPermissionPageModel, AdminRolePageModel, AdminRoleRowModel } from './admin.models';
import { AdminCountService } from './admin.count.service';
import { AdminReadCacheService } from './admin.read-cache.service';
export declare class AdminAccessService {
    private readonly prisma;
    private readonly counts;
    private readonly reads;
    constructor(prisma: PrismaService, counts: AdminCountService, reads: AdminReadCacheService);
    private static readonly ROLE_SORTS;
    roles(args: AdminRolesArgs): Promise<AdminRolePageModel>;
    private loadRoles;
    role(id: bigint): Promise<AdminRoleRowModel>;
    private static readonly PERM_SORTS;
    permissions(args: AdminPermissionsArgs): Promise<AdminPermissionPageModel>;
    private loadPermissions;
    permissionGroups(): Promise<string[]>;
    private loadPermissionGroups;
    roleOptions(): Promise<Array<{
        id: string;
        key: string;
        name: string;
        scope: string;
        permissionIds: string[];
    }>>;
    private loadRoleOptions;
}
