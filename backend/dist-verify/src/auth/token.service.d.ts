import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
export interface AccessPayload {
    sub: string;
    roleId: string | null;
    type: 'access';
}
export interface RequestMeta {
    ip?: string;
    userAgent?: string;
}
export interface IssuedTokens {
    accessToken: string;
    refreshToken: string;
    accessExpiresIn: string;
    refreshExpiresAt: Date;
    sessionId: string;
}
export declare class TokenService {
    private readonly jwt;
    private readonly config;
    private readonly prisma;
    private readonly cache;
    constructor(jwt: JwtService, config: ConfigService, prisma: PrismaService, cache: CacheService);
    private hashToken;
    private activeKey;
    isAccountActive(userId: bigint): Promise<boolean>;
    setAccountActiveFlag(userId: bigint, active: boolean): Promise<void>;
    private accessTtl;
    signAccess(userId: bigint, roleId: bigint | null): Promise<string>;
    verifyAccess(token: string): Promise<AccessPayload>;
    signPurposeToken(userId: bigint, purpose: string, expiresIn?: string): Promise<string>;
    verifyPurposeToken(token: string, purpose: string): Promise<bigint>;
    issueSession(userId: bigint, roleId: bigint | null, meta: RequestMeta): Promise<IssuedTokens>;
    private static readonly ROTATION_GRACE_SEC;
    private rotationKey;
    rotate(rawRefresh: string, meta: RequestMeta): Promise<IssuedTokens>;
    private static sessionInvalid;
    private redeemWithinGrace;
    private refreshTtl;
    revokeByRawToken(rawRefresh: string): Promise<void>;
    revokeAllForUser(userId: bigint): Promise<void>;
    isNewDevice(userId: bigint, meta: RequestMeta): Promise<boolean>;
}
