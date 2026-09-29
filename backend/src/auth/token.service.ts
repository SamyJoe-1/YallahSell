import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import type { StringValue } from 'ms';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import { ErrorCode } from '../common/errors/error-codes';

export interface AccessPayload {
  sub: string; // userId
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

/** Convert "15m" / "30d" / "45s" / "12h" to milliseconds. */
function durationMs(value: string): number {
  const m = /^(\d+)([smhd])$/.exec(value.trim());
  if (!m) return 0;
  const n = Number(m[1]);
  return (
    n * { s: 1e3, m: 6e4, h: 36e5, d: 864e5 }[m[2] as 's' | 'm' | 'h' | 'd']
  );
}

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  private hashToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  /**
   * The account kill-switch, cache-first.
   *
   * `users.active` is checked on EVERY authenticated request (see the auth
   * guards), so it cannot be a query — this is one Redis GET on the hot path,
   * with the DB touched only on a miss. `getOrLoad` single-flights the miss and
   * degrades to the loader when Redis is down (doctrine §5.1).
   *
   * TTL = the access-token lifetime (900s): freshness comes from
   * `setAccountActiveFlag` on the toggle, and this bound just caps the damage
   * of a missed invalidation to the same 15-minute window a stale access token
   * already carries.
   *
   * Soft-deleted counts as inactive here so an archived user is locked out the
   * same way, without the guards needing a second check.
   */
  private activeKey(userId: bigint): string {
    return `auth:actv:u${userId}`;
  }

  async isAccountActive(userId: bigint): Promise<boolean> {
    return this.cache.getOrLoad(this.activeKey(userId), 900, async () => {
      const row = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { active: true, deletedAt: true },
      });
      return !!row && row.active && row.deletedAt === null;
    });
  }

  /** Write-through the kill-switch so the guards see a toggle on the next request. */
  async setAccountActiveFlag(userId: bigint, active: boolean): Promise<void> {
    await this.cache.set(this.activeKey(userId), active, 900);
  }

  private accessTtl(): string {
    return this.config.get<string>('jwt.accessTtl') ?? '15m';
  }

  async signAccess(userId: bigint, roleId: bigint | null): Promise<string> {
    const payload: AccessPayload = {
      sub: userId.toString(),
      roleId: roleId ? roleId.toString() : null,
      type: 'access',
    };
    return this.jwt.signAsync(payload, {
      secret: this.config.getOrThrow<string>('jwt.accessSecret'),
      expiresIn: this.accessTtl() as StringValue,
    });
  }

  async verifyAccess(token: string): Promise<AccessPayload> {
    let payload: AccessPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessPayload>(token, {
        secret: this.config.getOrThrow<string>('jwt.accessSecret'),
      });
    } catch {
      throw new AppException(
        ErrorCode.TOKEN_EXPIRED,
        'Access token invalid or expired',
      );
    }

    // ▲ CRITICAL BOUNDARY. `signPurposeToken` (registration / login_2fa /
    // password_reset) signs with the SAME accessSecret, so a purpose token has a
    // valid signature here. Those tokens carry `purpose`, never `type: 'access'`
    // — without this check the login 2FA *challenge* token (handed out BEFORE
    // the OTP is entered), the 2h registration token, and the password-reset
    // token each work as a full-access bearer, silently bypassing 2FA and email
    // verification. Only a genuine session access token is accepted as one.
    if (payload.type !== 'access') {
      throw new AppException(
        ErrorCode.TOKEN_EXPIRED,
        'Access token invalid or expired',
      );
    }
    return payload;
  }

  /** Short-lived purpose token (registration flow / login 2FA challenge). */
  async signPurposeToken(
    userId: bigint,
    purpose: string,
    expiresIn = '30m',
  ): Promise<string> {
    return this.jwt.signAsync(
      { sub: userId.toString(), purpose },
      {
        secret: this.config.getOrThrow<string>('jwt.accessSecret'),
        expiresIn: expiresIn as StringValue,
      },
    );
  }

  async verifyPurposeToken(token: string, purpose: string): Promise<bigint> {
    try {
      const p = await this.jwt.verifyAsync<{ sub: string; purpose: string }>(
        token,
        { secret: this.config.getOrThrow<string>('jwt.accessSecret') },
      );
      if (p.purpose !== purpose) throw new Error('purpose mismatch');
      return BigInt(p.sub);
    } catch {
      throw new AppException(
        ErrorCode.SESSION_INVALID,
        'This link/token is invalid or has expired.',
      );
    }
  }

  /** Creates a session row + returns access & (raw) rotating refresh token. */
  async issueSession(
    userId: bigint,
    roleId: bigint | null,
    meta: RequestMeta,
  ): Promise<IssuedTokens> {
    const rawRefresh = randomBytes(48).toString('hex');
    const refreshTtl = this.config.get<string>('jwt.refreshTtl') ?? '30d';
    const session = await this.prisma.userSession.create({
      data: {
        userId,
        refreshTokenHash: this.hashToken(rawRefresh),
        userAgent: meta.userAgent?.slice(0, 512) ?? null,
        ip: meta.ip ?? null,
        expiresAt: new Date(Date.now() + durationMs(refreshTtl)),
      },
    });
    return {
      accessToken: await this.signAccess(userId, roleId),
      refreshToken: rawRefresh,
      accessExpiresIn: this.accessTtl(),
      refreshExpiresAt: session.expiresAt,
      sessionId: session.id,
    };
  }

  /** Rotates a refresh token: old session revoked, new one issued atomically. */
  async rotate(rawRefresh: string, meta: RequestMeta): Promise<IssuedTokens> {
    const hash = this.hashToken(rawRefresh);
    const session = await this.prisma.userSession.findFirst({
      where: { refreshTokenHash: hash },
      include: { user: true },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt.getTime() < Date.now()
    ) {
      throw new AppException(
        ErrorCode.SESSION_INVALID,
        'Session expired. Please sign in again.',
      );
    }

    // A disabled (or archived) account must not be able to mint a fresh access
    // token off a refresh token it still holds. The toggle already revokes
    // every session, so this is the backstop for a token issued in the
    // millisecond before that ran — and it keeps `rotate` correct on its own
    // rather than trusting the revoke to have won the race.
    if (!session.user.active || session.user.deletedAt) {
      throw new AppException(
        ErrorCode.ACCOUNT_DISABLED,
        'Your account is disabled. Contact support.',
      );
    }

    const rawNew = randomBytes(48).toString('hex');
    const refreshTtl = this.config.get<string>('jwt.refreshTtl') ?? '30d';

    const rotated = await this.prisma.$transaction(async (tx) => {
      await tx.userSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      return tx.userSession.create({
        data: {
          userId: session.userId,
          refreshTokenHash: this.hashToken(rawNew),
          userAgent: meta.userAgent?.slice(0, 512) ?? session.userAgent,
          ip: meta.ip ?? session.ip,
          expiresAt: new Date(Date.now() + durationMs(refreshTtl)),
        },
      });
    });

    return {
      accessToken: await this.signAccess(session.userId, session.user.roleId),
      refreshToken: rawNew,
      accessExpiresIn: this.accessTtl(),
      refreshExpiresAt: rotated.expiresAt,
      sessionId: rotated.id,
    };
  }

  async revokeByRawToken(rawRefresh: string): Promise<void> {
    await this.prisma.userSession.updateMany({
      where: { refreshTokenHash: this.hashToken(rawRefresh), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllForUser(userId: bigint): Promise<void> {
    await this.prisma.userSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /**
   * True only when the account has logged in before AND never from this IP.
   * The first-ever login is the account's main device: never alerts. Revoked
   * sessions still count as history, so logging out never makes the same IP
   * look new.
   */
  async isNewDevice(userId: bigint, meta: RequestMeta): Promise<boolean> {
    if (!meta.ip) return false;
    const known = await this.prisma.userSession.findFirst({
      where: { userId, ip: meta.ip },
      select: { id: true },
    });
    if (known) return false;
    const anyPrior = await this.prisma.userSession.findFirst({
      where: { userId },
      select: { id: true },
    });
    return anyPrior !== null;
  }
}
