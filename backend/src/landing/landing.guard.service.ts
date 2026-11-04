import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';

/**
 * 103 — the anti-abuse gate in front of every PUBLIC order door (single landing
 * page form and the store cart checkout).
 *
 * Three independent locks, because each one catches what the others cannot:
 *
 *   1. BOT CHALLENGE (Cloudflare Turnstile). Per-IP limits stop one machine;
 *      a botnet or a residential-proxy pool has thousands of IPs. Turnstile
 *      makes every order cost a solved browser challenge. ON when
 *      `TURNSTILE_SECRET_KEY` is set (it must be in production — the boot log
 *      says so loudly when it is not).
 *   2. PHONE BLOCKLIST (`blocked_phones`). A COD fraudster or prank caller
 *      re-orders with the same number from fresh IPs. The seller (or staff,
 *      platform-wide) blocks the number once. Decided against MySQL inside the
 *      mutation — never a cache (§5.1 hard limit).
 *   3. PHONE VELOCITY. One number may place at most `MAX_PER_PHONE_DAY` orders
 *      per seller per UTC day, whatever IP it comes from. Fixed window in Redis
 *      (degrades to in-process counting when Redis is down — see
 *      `CacheService.incrWindow`).
 *
 * The refusal messages are deliberately bland: a blocked number is told the
 * order could not be placed, not that it is blocked (that would teach the
 * fraudster to switch numbers).
 */
@Injectable()
export class LandingGuardService {
  private static readonly logger = new Logger(LandingGuardService.name);
  private static readonly VERIFY_URL =
    'https://challenges.cloudflare.com/turnstile/v0/siteverify';
  private static readonly VERIFY_TIMEOUT_MS = 4000;
  static readonly MAX_PER_PHONE_DAY = 4;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {
    if (
      !LandingGuardService.secret() &&
      process.env.NODE_ENV === 'production'
    ) {
      LandingGuardService.logger.error(
        'TURNSTILE_SECRET_KEY is NOT set — public order forms have NO bot challenge. ' +
          'Set it (and NEXT_PUBLIC_TURNSTILE_SITE_KEY on products-frontend) before opening sign-up.',
      );
    }
  }

  private static secret(): string {
    return (process.env.TURNSTILE_SECRET_KEY ?? '').trim();
  }

  static get challengeEnabled(): boolean {
    return LandingGuardService.secret() !== '';
  }

  /**
   * Verify a Turnstile token. Throws on a missing/invalid token.
   *
   * Transport failure (Cloudflare's verify endpoint unreachable / timed out)
   * FAILS OPEN with an error log: our traffic already rides Cloudflare, so an
   * outage there is an outage of the challenge AND of most attackers' path, and
   * refusing every real customer for it would be the worse failure. An explicit
   * `success: false` is always a refusal.
   */
  async assertHuman(
    token: string | null | undefined,
    ip: string | null,
  ): Promise<void> {
    const secret = LandingGuardService.secret();
    if (!secret) return;
    const fail = (): never => {
      throw AppException.validation(
        'Please complete the security check and try again.',
      );
    };
    if (!token || token.length > 2048) fail();

    const body = new URLSearchParams({ secret, response: token! });
    if (ip) body.set('remoteip', ip);
    let res: Response;
    try {
      res = await fetch(LandingGuardService.VERIFY_URL, {
        method: 'POST',
        body,
        // Ask for identity: never let a third party hand us a Brotli body
        // (defence in depth for CVE-2026-111497 on unpatched runtimes).
        headers: { 'accept-encoding': 'identity' },
        signal: AbortSignal.timeout(LandingGuardService.VERIFY_TIMEOUT_MS),
      });
    } catch (e) {
      LandingGuardService.logger.error(
        `Turnstile verify unreachable — failing OPEN for this request: ${(e as Error).message}`,
      );
      return;
    }
    if (!res.ok) {
      LandingGuardService.logger.error(
        `Turnstile verify HTTP ${res.status} — failing OPEN for this request`,
      );
      return;
    }
    const out = (await res.json().catch(() => null)) as {
      success?: boolean;
      'error-codes'?: string[];
    } | null;
    if (!out?.success) {
      LandingGuardService.logger.warn(
        `Turnstile refused ip=${ip} codes=${(out?.['error-codes'] ?? []).join(',')}`,
      );
      fail();
    }
  }

  /**
   * Blocklist + velocity for one order attempt. `velocity: false` for a
   * seller's own dashboard action (converting an abandoned checkout) — the
   * blocklist still applies there, the per-day cap does not.
   */
  async assertPhoneAllowed(
    merchantId: bigint,
    phoneCode: string,
    phone: string,
    opts: { velocity: boolean } = { velocity: true },
  ): Promise<void> {
    const key = phoneKey(phoneCode, phone);
    if (!key) {
      throw AppException.validation('Please enter a valid phone number.');
    }

    const blocked = await this.db.blockedPhone.findFirst({
      where: { phone: key, scopeKey: { in: [0n, merchantId] } },
      select: { id: true },
    });
    if (blocked) {
      LandingGuardService.logger.warn(
        `Blocked phone refused: merchant=${merchantId} phone=${mask(key)}`,
      );
      throw AppException.validation(
        'We could not place this order. Please contact the store.',
      );
    }

    if (!opts.velocity) return;
    const day = Math.floor(Date.now() / 86_400_000);
    const n = await this.cache.incrWindow(
      `rl:lp:phone:${merchantId}:${key}:${day}`,
      86_400,
    );
    if (n > LandingGuardService.MAX_PER_PHONE_DAY) {
      LandingGuardService.logger.warn(
        `Phone velocity hit: merchant=${merchantId} phone=${mask(key)} (${n} today)`,
      );
      throw AppException.validation(
        'This number has placed several orders today. The store will contact you.',
      );
    }
  }
}

/**
 * THE one phone normaliser for `blocked_phones`: digits of the country code +
 * digits of the number with trunk zeros dropped (`+20` + `01001234567` →
 * `201001234567`). Null when it cannot be a phone number.
 */
export function phoneKey(code: string, phone: string): string | null {
  const c = (code ?? '').replace(/\D/g, '');
  let p = (phone ?? '').replace(/\D/g, '');
  if (c && p.startsWith(c) && p.length > c.length + 6) p = p.slice(c.length);
  p = p.replace(/^0+/, '');
  const key = `${c}${p}`;
  return /^[0-9]{6,20}$/.test(key) ? key : null;
}

function mask(key: string): string {
  return `${key.slice(0, 4)}…${key.slice(-2)}`;
}
