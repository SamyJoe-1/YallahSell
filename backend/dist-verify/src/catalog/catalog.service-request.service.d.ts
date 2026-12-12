import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { ServiceRequestInput } from './dto/catalog.inputs';
export declare class CatalogServiceRequestService {
    private readonly db;
    private readonly cache;
    private readonly logger;
    private static readonly DEDUPE_MINUTES;
    constructor(db: CatalogPrismaService, cache: CacheService);
    submit(input: ServiceRequestInput, userId: bigint | null): Promise<{
        id: string;
        duplicate: boolean;
    }>;
}
