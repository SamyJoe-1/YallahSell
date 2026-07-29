import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { CacheService } from '../cache/cache.service';

export interface LegacyLinkPayload {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string;
  roleKey?: string;
}

/**
 * Hands a completed new-backend login/register off to the old Laravel
 * dashboard. See docs/LEGACY_V1_BRIDGE.md.
 *
 * The token is opaque and single-use: minted here (Redis SETEX), consumed
 * exactly once by `verify` (Redis GETDEL, atomic — a replay is a guaranteed
 * miss, not a race between a GET and a DEL). It carries only what the old app
 * needs to find-or-create its own linked `users` row by email; it is never a
 * bulk import and it never touches a password.
 */
@Injectable()
export class LegacyLinkService {
  private readonly logger = new Logger(LegacyLinkService.name);

  constructor(
    private readonly cache: CacheService,
    private readonly config: ConfigService,
  ) {}

  private key(token: string): string {
    return `legacy:link:${token}`;
  }

  get enabled(): boolean {
    return this.config.get<boolean>('legacyLink.enabled') ?? false;
  }

  /**
   * Mint a one-time login URL for the old dashboard, or null when the bridge
   * is disabled (the normal state once cutover happens — see
   * docs/LEGACY_V1_CUTOVER.md). Redis being down fails closed: no token, no
   * URL, rather than a link that can never be verified.
   */
  async mintUrl(payload: LegacyLinkPayload): Promise<string | null> {
    if (!this.enabled) return null;
    if (!this.cache.isUp) {
      this.logger.error('Redis unavailable — cannot mint legacy link token');
      return null;
    }

    const token = randomBytes(32).toString('hex');
    const ttl = this.config.get<number>('legacyLink.ttlSeconds') ?? 30;
    await this.cache.set(this.key(token), payload, ttl);

    const base = this.config.get<string>('legacyLink.laravelUrl') ?? '';
    const url = new URL('/link-login', base);
    url.searchParams.set('t', token);
    return url.toString();
  }

  /** Single-use consume, called only by the internal verify endpoint. */
  async consume(token: string): Promise<LegacyLinkPayload | null> {
    const raw = await this.cache.getDel(this.key(token));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as LegacyLinkPayload;
    } catch {
      return null;
    }
  }
}
