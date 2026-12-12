import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { MerchantScopeService } from '../scope/merchant-scope.service';
import type { AgencyBrandingModel, AgencyContactModel } from './agency.models';
export declare class AgencyPublicService {
    private readonly prisma;
    private readonly cache;
    private readonly scope;
    constructor(prisma: PrismaService, cache: CacheService, scope: MerchantScopeService);
    branding(rawCode: string): Promise<AgencyBrandingModel | null>;
    contactFor(userId: bigint): Promise<AgencyContactModel | null>;
}
