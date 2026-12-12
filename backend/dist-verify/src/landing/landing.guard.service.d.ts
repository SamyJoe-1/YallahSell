import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
export interface Visitor {
    ip: string | null;
    country: string | null;
    deviceId?: string | null;
    fingerprint?: string | null;
    captchaToken?: string | null;
}
type Kind = 'phone' | 'device' | 'fp' | 'ip';
export declare class LandingGuardService {
    private readonly db;
    private readonly cache;
    private static readonly logger;
    private static readonly VERIFY_URL;
    private static readonly VERIFY_TIMEOUT_MS;
    static readonly FREE_ATTEMPTS = 3;
    static readonly ORDERS_PER_PHONE_DAY = 2;
    static readonly BURST_PER_MINUTE = 3;
    static readonly PAGE_FLOOD_10MIN = 30;
    static readonly HOUR = 3600000;
    static readonly BASE: Record<'phone_daily' | 'ip_burst', number>;
    static readonly SECOND_STRIKE_MS: number;
    static readonly STRIKE_MEMORY_DAYS = 30;
    constructor(db: CatalogPrismaService, cache: CacheService);
    private static secret;
    static blocked(): AppException;
    static challenge(): AppException;
    static unavailable(): AppException;
    preflight(v: Visitor, ctx: {
        merchantId: bigint;
        pageId?: string | null;
        phoneCode?: string | null;
        phone?: string | null;
        allowedCountries?: unknown;
    }): Promise<void>;
    assertPhoneAllowed(merchantId: bigint, phoneCode: string, phone: string, v: Pick<Visitor, 'ip' | 'deviceId' | 'fingerprint'> | null, opts?: {
        quota: boolean;
        whatsapp?: string | null;
    }): Promise<void>;
    strike(rule: 'phone_daily' | 'ip_burst', merchantId: bigint, ids: Partial<Record<Kind, string | null>>): Promise<void>;
    private activeBlocks;
    isDeviceBlocked(merchantId: bigint, deviceId: string | null | undefined): Promise<boolean>;
    private verifyChallenge;
}
export declare function phoneKey(code: string, phone: string): string | null;
export declare function countryAllowed(raw: unknown, country: string | null): boolean;
export {};
