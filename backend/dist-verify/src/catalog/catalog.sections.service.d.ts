import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { Locale } from './catalog.models';
export interface SectionConfig {
    key: string;
    badge: string;
    titleAr: string;
    titleEn: string;
    titleRu: string;
    limit: number;
}
export interface ResolvedSection extends SectionConfig {
    title: string;
}
export declare const CATALOG_SECTIONS_KEY = "catalog.sections";
export declare class CatalogSectionsService {
    private readonly prisma;
    private readonly cache;
    private readonly logger;
    private static readonly TTL;
    constructor(prisma: PrismaService, cache: CacheService);
    list(): Promise<SectionConfig[]>;
    resolved(locale: Locale): Promise<ResolvedSection[]>;
    private load;
    private validate;
    ensureSeeded(): Promise<void>;
}
