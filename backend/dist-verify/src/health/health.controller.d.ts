import { PrismaService } from '../prisma/prisma.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
export interface ReadinessReport {
    status: 'ready' | 'degraded';
    db: boolean;
    catalogDb: boolean;
    redis: boolean;
}
export declare class HealthController {
    private readonly prisma;
    private readonly catalog;
    private readonly cache;
    constructor(prisma: PrismaService, catalog: CatalogPrismaService, cache: CacheService);
    liveness(): {
        status: 'ok';
    };
    readiness(): Promise<ReadinessReport>;
    private ping;
}
