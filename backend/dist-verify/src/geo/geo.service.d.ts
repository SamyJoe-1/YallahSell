import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
export declare class GeoService {
    private readonly db;
    private readonly cache;
    private static readonly TTL;
    constructor(db: CatalogPrismaService, cache: CacheService);
    private static cityKey;
    private static areaKey;
    private static readonly DIAL_KEY;
    private static readonly COUNTRIES_KEY;
    private static readonly ALL_COUNTRIES_KEY;
    cities(countryId: number): Promise<{
        id: bigint;
        countryId: number;
        nameAr: string;
        nameEn: string;
    }[]>;
    areas(cityId: bigint): Promise<{
        id: bigint;
        cityId: bigint;
        nameAr: string;
        nameEn: string;
    }[]>;
    countries(): Promise<{
        code: string;
        id: number;
        nameAr: string;
        nameEn: string;
        flagSvg: string;
    }[]>;
    allCountries(): Promise<{
        code: string;
        id: number;
        nameAr: string;
        nameEn: string;
        flagSvg: string;
    }[]>;
    dialCodes(): Promise<{
        code: string;
        id: number;
        nameAr: string;
        nameEn: string;
        flagSvg: string;
        phoneCode: string | null;
    }[]>;
    knownDialCodes(): Promise<string[]>;
    dialCodeFor(countryId: number): Promise<string>;
    invalidateCity(countryId: number): Promise<void>;
    invalidateArea(cityId: bigint): Promise<void>;
    invalidateDialCodes(): Promise<void>;
    invalidateCountries(): Promise<void>;
}
