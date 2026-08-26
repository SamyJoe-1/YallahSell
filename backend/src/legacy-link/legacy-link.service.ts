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
  /** `?ref=CODE` captured at registration; only set the first time this
   * identity reaches the old app (see LinkLoginController::consume). */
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

  /**
   * Checks a credential against the legacy Laravel app's real (years-old)
   * user base — the source of truth for accounts that predate the new
   * backend. Called from AuthService.login when no native account (or no
   * native password) matches locally. Never throws on a bad credential or a
   * legacy-side outage: both come back as `null`, same as a local miss, so
   * the caller's uniform "invalid credentials" error stays uniform.
   */
  async verifyLegacyCredentials(
    identifier: string,
    password: string,
  ): Promise<LegacyCredentialMatch | null> {
    const base = this.config.get<string>('legacyLink.laravelUrl') ?? '';
    const secret = this.config.get<string>('legacyLink.secret') ?? '';
    if (!base || !secret) return null;

    try {
      const res = await fetch(new URL('/api/internal/legacy-authenticate', base), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Secret': secret,
        },
        body: JSON.stringify({ identifier, password }),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return null;

      const data = (await res.json()) as {
        success?: boolean;
        name?: string;
        email?: string;
        phone?: string;
        role_id?: number | null;
      };
      if (!data.success || !data.email) return null;

      const parts = String(data.name ?? '').trim().split(/\s+/, 2);
      return {
        email: data.email,
        firstName: parts[0] ?? '',
        lastName: parts[1] ?? '',
        phone: data.phone ?? undefined,
        legacyRoleId: data.role_id ?? null,
      };
    } catch (err) {
      this.logger.error(
        `Legacy credential check failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  /**
   * Checks a phone/email pair against the legacy Laravel app's real
   * (years-old) user base BEFORE this backend creates an account with them —
   * the legacy `users` table has a NOT NULL + UNIQUE phone column that this
   * app's registration never used to check, which let a duplicate phone
   * through here and then hard-failed the one-time link-login handoff on
   * the old side (see LinkLoginController::consume). Only called while the
   * bridge is enabled — once LEGACY_V1_CUTOVER retires the old app, its
   * `users` table stops being a namespace anyone can collide with. Never
   * throws and never blocks registration on its own failure or on the
   * bridge being disabled: both come back as `null`, same as
   * `verifyLegacyCredentials`, so a legacy-side outage degrades to "skip the
   * check" rather than "no one can register".
   */
  async checkAvailability(params: {
    phone?: string;
    email?: string;
  }): Promise<LegacyAvailability | null> {
    if (!this.enabled) return null;
    if (!params.phone && !params.email) return null;

    const base = this.config.get<string>('legacyLink.laravelUrl') ?? '';
    const secret = this.config.get<string>('legacyLink.secret') ?? '';
    if (!base || !secret) return null;

    try {
      const res = await fetch(
        new URL('/api/internal/legacy-check-availability', base),
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Internal-Secret': secret,
          },
          body: JSON.stringify(params),
          signal: AbortSignal.timeout(3000),
        },
      );
      if (!res.ok) return null;

      const data = (await res.json()) as {
        phone_taken?: boolean;
        email_taken?: boolean;
      };
      return {
        phoneTaken: !!data.phone_taken,
        emailTaken: !!data.email_taken,
      };
    } catch (err) {
      this.logger.error(
        `Legacy availability check failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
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
