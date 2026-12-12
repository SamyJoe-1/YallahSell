import { ConfigService } from '@nestjs/config';
import { CacheService } from '../cache/cache.service';
export interface LegacyLinkPayload {
    userId: string;
    email: string;
    firstName: string;
    lastName: string;
    phone?: string;
    roleKey?: string;
    ref?: string;
}
export interface LegacyCredentialMatch {
    email: string;
    firstName: string;
    lastName: string;
    phone?: string;
    legacyRoleId: number | null;
}
export interface LegacyAvailability {
    phoneTaken: boolean;
    emailTaken: boolean;
}
export declare class LegacyLinkService {
    private readonly cache;
    private readonly config;
    private readonly logger;
    constructor(cache: CacheService, config: ConfigService);
    private key;
    get enabled(): boolean;
    mintUrl(payload: LegacyLinkPayload): Promise<string | null>;
    verifyLegacyCredentials(identifier: string, password: string): Promise<LegacyCredentialMatch | null>;
    checkAvailability(params: {
        phone?: string;
        email?: string;
    }): Promise<LegacyAvailability | null>;
    consume(token: string): Promise<LegacyLinkPayload | null>;
}
