import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';

/** Who is on the other end of a public request — everything we can know. */
export interface Visitor {
  ip: string | null;
  /** ISO alpha-2 from Cloudflare (trusted edge only), or null = unknown. */
  country: string | null;
  /** Random id our storefront keeps in the browser (cookie + localStorage). */
  deviceId?: string | null;
  /** Hash of stable browser traits. Soft signal only — see below. */
  fingerprint?: string | null;
  captchaToken?: string | null;
}

type Kind = 'phone' | 'device' | 'fp' | 'ip';

/**
 * 103/104 — the ABUSE ENGINE in front of every public door (single landing
 * page form, store cart checkout, report form).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE RULES (owner's spec, 2026-11-04)
 * ═════════════════════════════════════════════════════════════════════════════
 *  CHALLENGE  A visitor's 4th attempt within 24h — failed ones count — must
 *             pass Cloudflare Turnstile. So must any request that did not come
 *             from our storefront (no device id), any flagged IP/fingerprint,
 *             and every order on a page under a flood.
 *  PHONE      The 3rd order from one phone at one store in a day is refused
 *             (WhatsApp popup) and strikes phone + device (+ IP/fp challenge).
 *  BURST      More than 3 attempts in one minute from one IP is refused and
 *             strikes device (+ IP/fp challenge).
 *  ESCALATION Per identity, within 30 days: 1st strike = the rule's base time
 *             (phone 72h, burst 1h) · 2nd = 7 days · 3rd = PERMANENT and
 *             platform-wide (until staff lift it).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY AN IP / FINGERPRINT IS NEVER HARD-BLOCKED
 * ═════════════════════════════════════════════════════════════════════════════
 * Gulf mobile carriers put thousands of phones behind ONE public IP (CGNAT),
 * and one iPhone model with default settings yields one fingerprint. A hard
 * block on either would refuse every innocent customer sharing it. So those
 * two are put on CHALLENGE: a bot is stopped, a human clicks once and orders.
 * Hard blocks land only on what identifies ONE person: phone and device id.
 *
 * Decisions use MySQL (`abuse_blocks`, `abuse_strikes`) for anything that must
 * survive a restart, and Redis fixed windows for the short counters (these
 * degrade to per-process counting when Redis is down — `incrWindow`).
 */
@Injectable()
export class LandingGuardService {
  private static readonly logger = new Logger(LandingGuardService.name);
  private static readonly VERIFY_URL =
    'https://challenges.cloudflare.com/turnstile/v0/siteverify';
  private static readonly VERIFY_TIMEOUT_MS = 4000;

  /** Free attempts per visitor per 24h before the challenge appears. */
  static readonly FREE_ATTEMPTS = 3;
  /** Orders one phone may place at one store per day (the next is refused). */
  static readonly ORDERS_PER_PHONE_DAY = 2;
  /** Attempts one IP may make in a minute before the burst rule fires. */
  static readonly BURST_PER_MINUTE = 3;
  /** Orders on one page in 10 minutes after which EVERY order is challenged. */
  static readonly PAGE_FLOOD_10MIN = 30;

  static readonly HOUR = 3_600_000;
  static readonly BASE: Record<'phone_daily' | 'ip_burst', number> = {
    phone_daily: 72 * LandingGuardService.HOUR,
    ip_burst: 1 * LandingGuardService.HOUR,
  };
  static readonly SECOND_STRIKE_MS = 7 * 24 * LandingGuardService.HOUR;
  static readonly STRIKE_MEMORY_DAYS = 30;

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

  /* ══════════════════════════════════════════════════════════════════════
   * REFUSALS — `details.reason` tells the storefront what to show.
   * ══════════════════════════════════════════════════════════════════════ */

  static blocked(): AppException {
    // Deliberately bland: never say "blocked" (a fraudster would switch
    // numbers) and never offer WhatsApp to someone we have stopped for abuse.
    return AppException.validation(
      'We could not place this order. Please contact the store.',
      { reason: 'blocked' },
    );
  }

  static challenge(): AppException {
    return AppException.validation(
      'Please complete the security check and try again.',
      { reason: 'challenge' },
    );
  }

  static unavailable(): AppException {
    return AppException.validation('This store is not available.', {
      reason: 'unavailable',
    });
  }

  /* ══════════════════════════════════════════════════════════════════════
   * 1. PREFLIGHT — every attempt, before any validation, failed ones count.
   * ══════════════════════════════════════════════════════════════════════ */

  async preflight(
    v: Visitor,
    ctx: {
      merchantId: bigint;
      pageId?: string | null;
      phoneCode?: string | null;
      phone?: string | null;
      allowedCountries?: unknown;
    },
  ): Promise<void> {
    // Country lock: the store does not exist for visitors outside its list.
    if (!countryAllowed(ctx.allowedCountries, v.country)) {
      throw LandingGuardService.unavailable();
    }

    const deviceId = cleanId(v.deviceId);
    const fp = cleanFp(v.fingerprint);
    const now = Date.now();
    const minute = Math.floor(now / 60_000);
    const tenMin = Math.floor(now / 600_000);

    const [ipDay, devDay, burst, flood] = await Promise.all([
      v.ip ? this.cache.incrWindow(`ab:att:i:${v.ip}`, 86_400) : 0,
      deviceId ? this.cache.incrWindow(`ab:att:d:${deviceId}`, 86_400) : 0,
      v.ip ? this.cache.incrWindow(`ab:burst:${v.ip}:${minute}`, 60) : 0,
      ctx.pageId
        ? this.cache.incrWindow(`ab:flood:${ctx.pageId}:${tenMin}`, 600)
        : 0,
    ]);

    // BURST — more than 3 attempts a minute from one IP.
    if (burst > LandingGuardService.BURST_PER_MINUTE) {
      // Strike once per minute window, not on every request in it.
      if (burst === LandingGuardService.BURST_PER_MINUTE + 1) {
        await this.strike('ip_burst', ctx.merchantId, {
          device: deviceId,
          ip: v.ip,
          fp,
        });
      }
      throw LandingGuardService.blocked();
    }

    const phone = ctx.phone ? phoneKey(ctx.phoneCode ?? '', ctx.phone) : null;
    const active = await this.activeBlocks(ctx.merchantId, {
      phone,
      device: deviceId,
      fp,
      ip: v.ip,
    });
    if (active.some((b) => b.mode === 'block')) {
      LandingGuardService.logger.warn(
        `Blocked identity refused: merchant=${ctx.merchantId} ${active
          .filter((b) => b.mode === 'block')
          .map((b) => `${b.kind}=${mask(b.value)}`)
          .join(' ')}`,
      );
      throw LandingGuardService.blocked();
    }

    const needsChallenge =
      active.length > 0 || // a challenge-mode flag on this IP/fingerprint
      !deviceId || // not sent by our storefront page
      Math.max(ipDay, devDay) > LandingGuardService.FREE_ATTEMPTS ||
      flood > LandingGuardService.PAGE_FLOOD_10MIN;
    if (needsChallenge) await this.verifyChallenge(v.captchaToken, v.ip);
  }

  /* ══════════════════════════════════════════════════════════════════════
   * 2. PHONE QUOTA — after validation, right before the order is written.
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * The store's manual blocklist always; the daily quota only on the public
   * door (`quota: false` for a seller converting his own abandoned checkout).
   * Throws the WhatsApp-popup refusal when the quota is exceeded.
   */
  async assertPhoneAllowed(
    merchantId: bigint,
    phoneCode: string,
    phone: string,
    v: Pick<Visitor, 'ip' | 'deviceId' | 'fingerprint'> | null,
    opts: { quota: boolean; whatsapp?: string | null } = { quota: true },
  ): Promise<void> {
    const key = phoneKey(phoneCode, phone);
    if (!key) {
      throw AppException.validation('Please enter a valid phone number.');
    }

    const manual = await this.db.blockedPhone.findFirst({
      where: { phone: key, scopeKey: { in: [0n, merchantId] } },
      select: { id: true },
    });
    if (manual) {
      LandingGuardService.logger.warn(
        `Manually blocked phone refused: merchant=${merchantId} phone=${mask(key)}`,
      );
      throw LandingGuardService.blocked();
    }
    if (!opts.quota) return;

    const day = Math.floor(Date.now() / 86_400_000);
    const n = await this.cache.incrWindow(
      `ab:ph:${merchantId}:${key}:${day}`,
      86_400,
    );
    if (n > LandingGuardService.ORDERS_PER_PHONE_DAY) {
      // EVERY over-limit attempt that reaches here is a fresh offence: while a
      // block is active, preflight refuses before we get here; after staff lift
      // it, reoffending must escalate (7 days, then permanent) — not slip by.
      await this.strike('phone_daily', merchantId, {
        phone: key,
        device: cleanId(v?.deviceId),
        ip: v?.ip ?? null,
        fp: cleanFp(v?.fingerprint),
      });
      throw AppException.validation(
        "You've reached today's order limit for this number. Please contact the store on WhatsApp.",
        { reason: 'limit', whatsapp: opts.whatsapp ?? null },
      );
    }
  }

  /* ══════════════════════════════════════════════════════════════════════
   * STRIKES & BLOCKS
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * One offence. For each identity: bump its strike count (reset after 30
   * quiet days), derive the duration from the count, and write a block.
   * phone/device → `block`; ip/fp → `challenge` (see the class comment).
   */
  async strike(
    rule: 'phone_daily' | 'ip_burst',
    merchantId: bigint,
    ids: Partial<Record<Kind, string | null>>,
  ): Promise<void> {
    const now = Date.now();
    for (const kind of ['phone', 'device', 'fp', 'ip'] as const) {
      const value = ids[kind];
      if (!value) continue;
      try {
        // Atomic upsert: two simultaneous offences both count.
        await this.db.$executeRaw`
          INSERT INTO abuse_strikes (kind, value, count, last_at) VALUES (${kind}, ${value}, 1, NOW())
          ON DUPLICATE KEY UPDATE
            count = IF(last_at < NOW() - INTERVAL ${LandingGuardService.STRIKE_MEMORY_DAYS} DAY, 1, count + 1),
            last_at = NOW()`;
        const row = await this.db.abuseStrike.findUnique({
          where: { kind_value: { kind, value } },
          select: { count: true },
        });
        const strike = row?.count ?? 1;
        const permanent = strike >= 3;
        const ms =
          strike === 1
            ? LandingGuardService.BASE[rule]
            : LandingGuardService.SECOND_STRIKE_MS;
        await this.db.abuseBlock.create({
          data: {
            kind,
            value,
            // Permanent = platform-wide: a confirmed repeat abuser is not
            // welcome at the next store either.
            merchantId: permanent ? null : merchantId,
            mode: kind === 'ip' || kind === 'fp' ? 'challenge' : 'block',
            reason: rule,
            strike: Math.min(strike, 255),
            until: permanent ? null : new Date(now + ms),
          },
        });
        LandingGuardService.logger.warn(
          `Abuse strike ${strike} (${rule}) on ${kind}=${mask(value)} merchant=${merchantId} → ${
            permanent
              ? 'PERMANENT'
              : `${Math.round(ms / LandingGuardService.HOUR)}h`
          }`,
        );
      } catch (e) {
        // A failed strike must not turn a refusal into an accepted order.
        LandingGuardService.logger.error(
          `strike ${kind} failed: ${(e as Error).message}`,
        );
      }
    }
  }

  private async activeBlocks(
    merchantId: bigint,
    ids: Partial<Record<Kind, string | null>>,
  ): Promise<
    Array<{ kind: Kind; value: string; mode: 'block' | 'challenge' }>
  > {
    const pairs = (Object.entries(ids) as Array<[Kind, string | null]>).filter(
      ([, v]) => Boolean(v),
    ) as Array<[Kind, string]>;
    if (!pairs.length) return [];
    const rows = await this.db.abuseBlock.findMany({
      where: {
        OR: pairs.map(([kind, value]) => ({ kind, value })),
        scopeKey: { in: [0n, merchantId] },
        liftedAt: null,
        AND: [{ OR: [{ until: null }, { until: { gt: new Date() } }] }],
      },
      select: { kind: true, value: true, mode: true },
      take: 20,
    });
    return rows;
  }

  /** Is this device blocked at this store? (lead capture uses it, no throw.) */
  async isDeviceBlocked(
    merchantId: bigint,
    deviceId: string | null | undefined,
  ): Promise<boolean> {
    const id = cleanId(deviceId);
    if (!id) return false;
    const rows = await this.activeBlocks(merchantId, { device: id });
    return rows.some((r) => r.mode === 'block');
  }

  /* ══════════════════════════════════════════════════════════════════════
   * TURNSTILE
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Transport failure (Cloudflare's verify endpoint unreachable / timed out)
   * FAILS OPEN with an error log: our traffic already rides Cloudflare, so an
   * outage there is an outage of the challenge AND of most attackers' path.
   * An explicit `success: false` is always a refusal. With no secret
   * configured there is nothing to verify against: logged, allowed.
   */
  private async verifyChallenge(
    token: string | null | undefined,
    ip: string | null,
  ): Promise<void> {
    const secret = LandingGuardService.secret();
    if (!secret) return;
    if (!token || token.length > 2048) throw LandingGuardService.challenge();

    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.set('remoteip', ip);
    let res: Response;
    try {
      res = await fetch(LandingGuardService.VERIFY_URL, {
        method: 'POST',
        body,
        // Never let a third party hand us a Brotli body (CVE-2026-111497).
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
      throw LandingGuardService.challenge();
    }
  }
}

/* ── pure helpers ─────────────────────────────────────────────────────────── */

/**
 * THE one phone normaliser for `blocked_phones` / abuse keys: digits of the
 * country code + digits of the number with trunk zeros dropped (`+20` +
 * `01001234567` → `201001234567`). Null when it cannot be a phone number.
 */
export function phoneKey(code: string, phone: string): string | null {
  const c = (code ?? '').replace(/\D/g, '');
  let p = (phone ?? '').replace(/\D/g, '');
  if (c && p.startsWith(c) && p.length > c.length + 6) p = p.slice(c.length);
  p = p.replace(/^0+/, '');
  const key = `${c}${p}`;
  return /^[0-9]{6,20}$/.test(key) ? key : null;
}

/** NULL / [] / unparseable = open to everyone; unknown visitor country = allowed. */
export function countryAllowed(raw: unknown, country: string | null): boolean {
  if (!Array.isArray(raw) || raw.length === 0 || !country) return true;
  return raw.some((c) => typeof c === 'string' && c.toUpperCase() === country);
}

function cleanId(v: string | null | undefined): string | null {
  return typeof v === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(v) ? v : null;
}

function cleanFp(v: string | null | undefined): string | null {
  return typeof v === 'string' && /^[a-f0-9]{16,64}$/.test(v) ? v : null;
}

function mask(v: string): string {
  return v.length <= 6 ? '***' : `${v.slice(0, 4)}…${v.slice(-2)}`;
}
