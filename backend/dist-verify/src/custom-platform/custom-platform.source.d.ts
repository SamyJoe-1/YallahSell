import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { ConfigService } from '@nestjs/config';
import { Locale } from '../catalog/catalog.models';
import type { CanonicalProduct } from './custom-platform.mapping';
export declare class CustomPlatformSource {
    private readonly db;
    private readonly config;
    private readonly logger;
    private static readonly BATCH;
    constructor(db: CatalogPrismaService, config: ConfigService);
    first(locale: Locale): Promise<CanonicalProduct | null>;
    all(locale: Locale): Promise<CanonicalProduct[]>;
    private page;
    private absolute;
}
