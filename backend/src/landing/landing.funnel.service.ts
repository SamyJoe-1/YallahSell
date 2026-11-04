import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { isBot } from '../blog/blog.analytics.classify';
import { landingStatsKey } from './landing.service';
import { LandingGuardService } from './landing.guard.service';
import type { LandingLeadInput } from './landing.models';

/**
 * 083 — the landing-page FUNNEL: views → abandoned checkouts → orders.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * VIEWS: AGGREGATED IN PROCESS, FLUSHED AS ADDITIVE UPSERTS
 * ═════════════════════════════════════════════════════════════════════════════
 * Same pipeline as the blog's first-party analytics. A view beacon only bumps a
 * Map entry; every 10s the Map is swapped out and written as one
 * `INSERT … SELECT … ON DUPLICATE KEY UPDATE views = views + n` per page.
 * Additive upserts commute, so N API instances flush concurrently with no lock
 * and no lost update. A 100k-visit ad day is a few thousand statements, not
 * 100k. A crash loses at most one window of VIEWS — never an order or a lead,
 * which are written with their own request.
 *
 * `INSERT … SELECT FROM landing_pages WHERE id = ?` rather than `VALUES`: the
 * page id arrives from an anonymous beacon, and a made-up id must insert
 * nothing — not fail the FK and take the rest of the batch with it.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * LEADS: WRITTEN WITH THE REQUEST, KEYED BY THE FORM'S IDEMPOTENCY KEY
 * ═════════════════════════════════════════════════════════════════════════════
 * See `landing_leads` in 083. One row per form instance, upserted as the
 * customer types; flipped to `converted` by the order that same form places.
 */
@Injectable()
export class LandingFunnelService implements OnModuleInit, OnModuleDestroy {
  private static readonly logger = new Logger(LandingFunnelService.name);
  private static readonly FLUSH_MS = 10_000;
  private static readonly WINDOW_SEC = 60;
  /** A person reloading a page a lot; a script hammering it is far above. */
  private static readonly MAX_VIEWS_PER_IP = 60;
  /** Lead upserts: one per field blur, a handful per real customer. */
  private static readonly MAX_LEADS_PER_IP = 30;

  /** `${day}|${pageId}` → views since the last flush. */
  private views = new Map<string, number>();
  private timer?: NodeJS.Timeout;
  private flushing = false;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly guard: LandingGuardService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.flush(), LandingFunnelService.FLUSH_MS);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.flush();
  }

  /* ── views ─────────────────────────────────────────────────────────────── */

  /**
   * Count one page view. Never throws, never waits on the database: a broken
   * counter must not be visible to a customer on a paid landing page.
   */
  async view(pageId: string, ip: string | undefined, ua: string | undefined): Promise<boolean> {
    if (!/^\d{7}$/.test(pageId) || isBot(ua)) return false;
    if (ip) {
      const bucket = Math.floor(Date.now() / 1000 / LandingFunnelService.WINDOW_SEC);
      const n = await this.cache.incrWindow(
        `rl:lpv:${ip}:${bucket}`,
        LandingFunnelService.WINDOW_SEC,
      );
      if (n > LandingFunnelService.MAX_VIEWS_PER_IP) return false;
    }
    const key = `${utcDay()}|${pageId}`;
    this.views.set(key, (this.views.get(key) ?? 0) + 1);
    return true;
  }

  async flush(): Promise<void> {
    if (this.flushing || this.views.size === 0) return;
    this.flushing = true;
    const batch = this.views;
    this.views = new Map();
    try {
      for (const [key, n] of batch) {
        const [day, pageId] = key.split('|');
        await this.db.$executeRaw`
          INSERT INTO landing_page_stats (landing_page_id, day, views)
          SELECT id, ${day}, ${n} FROM landing_pages WHERE id = ${pageId}
          ON DUPLICATE KEY UPDATE views = views + ${n}`;
      }
    } catch (e) {
      // Put the unwritten counts back rather than dropping a window of views
      // because MySQL blipped. Additive, so re-adding is exact.
      for (const [key, n] of batch) this.views.set(key, (this.views.get(key) ?? 0) + n);
      LandingFunnelService.logger.error(
        `Landing view flush failed (${batch.size} keys kept for retry): ${(e as Error).message}`,
      );
    } finally {
      this.flushing = false;
    }
  }

  /* ── orders ────────────────────────────────────────────────────────────── */

  /**
   * An accepted order: count it, and close the abandoned checkout the same
   * form opened (if it did). Called AFTER the order committed — a stats or lead
   * write failing here must not fail an order the customer already has.
   */
  async orderPlaced(
    page: { id: string; merchantId: bigint },
    sessionKey: string,
    orderId: bigint,
    total: Prisma.Decimal,
  ): Promise<void> {
    try {
      await this.db.$executeRaw`
        INSERT INTO landing_page_stats (landing_page_id, day, orders, revenue)
        VALUES (${page.id}, ${utcDay()}, 1, ${total.toFixed(2)})
        ON DUPLICATE KEY UPDATE orders = orders + 1, revenue = revenue + ${total.toFixed(2)}`;
      await this.db.landingLead.updateMany({
        where: { sessionKey, landingPageId: page.id, status: { not: 'converted' } },
        data: { status: 'converted', orderId },
      });
    } catch (e) {
      LandingFunnelService.logger.error(
        `Landing funnel write after order ${orderId} failed: ${(e as Error).message}`,
      );
    }
    await this.cache.del(landingStatsKey(page.merchantId));
  }

  /* ── abandoned checkouts ───────────────────────────────────────────────── */

  /**
   * Upsert the abandoned checkout for one form instance.
   *
   * Returns quietly for everything a stranger could use to learn something —
   * unknown page, bad phone, rate-limited — because this endpoint is fired in
   * the background of a form and has nothing useful to show a customer anyway.
   */
  async captureLead(input: LandingLeadInput, ip: string | undefined): Promise<boolean> {
    const digits = input.phone.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) return false;

    if (ip) {
      const bucket = Math.floor(Date.now() / 1000 / LandingFunnelService.WINDOW_SEC);
      const n = await this.cache.incrWindow(
        `rl:lpl:${ip}:${bucket}`,
        LandingFunnelService.WINDOW_SEC,
      );
      if (n > LandingFunnelService.MAX_LEADS_PER_IP) return false;
    }

    const page = await this.db.landingPage.findFirst({
      where: { id: input.landingPageId, status: 'approved', deletedAt: null },
      select: { id: true, merchantId: true },
    });
    if (!page) return false;
    // 104 — a device blocked for abuse does not get to fill the seller's
    // abandoned-checkout queue either. Answers false, as for any refusal.
    if (await this.guard.isDeviceBlocked(page.merchantId, input.deviceId)) return false;

    // The variety, resolved against THIS page's SKUs only (same rule as the
    // order path): a code from some other page resolves to nothing.
    let skuId: bigint | null = null;
    if (input.skuCode) {
      const onPage = await this.db.landingPageSku.findMany({
        where: { landingPageId: page.id },
        select: { skuId: true },
      });
      const sku = onPage.length
        ? await this.db.productSku.findFirst({
            where: {
              id: { in: onPage.map((r) => r.skuId) },
              skuList: { code: input.skuCode },
            },
            select: { id: true },
          })
        : null;
      skuId = sku?.id ?? null;
    }

    const clip = (v: string | undefined, n: number) => {
      const s = (v ?? '').trim();
      return s ? s.slice(0, n) : null;
    };
    const data = {
      fullName: clip(input.fullName, 120),
      phoneCode: input.phoneCode.replace(/[^\d+]/g, '').slice(0, 6),
      phone: digits,
      city: clip(input.city, 120),
      address: clip(input.address, 500),
      skuId,
      quantity: input.quantity,
      utm: input.utm?.length
        ? (Object.fromEntries(input.utm.map((u) => [u.key, u.value])) as never)
        : undefined,
    };

    // Update first: the common case is the same form re-sending as fields fill.
    // Scoped to this page AND still open — a converted lead is history, and a
    // key belonging to another page is not this caller's to touch.
    const updated = await this.db.landingLead.updateMany({
      where: { sessionKey: input.sessionKey, landingPageId: page.id, status: 'open' },
      data,
    });
    if (updated.count) return true;

    try {
      await this.db.landingLead.create({
        data: {
          ...data,
          sessionKey: input.sessionKey,
          landingPageId: page.id,
          merchantId: page.merchantId,
        },
      });
    } catch (e) {
      // P2002: a concurrent capture for the same form created it first, or the
      // key already exists as converted/dismissed or on another page. Either
      // way there is nothing to add.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return false;
      }
      throw e;
    }
    await this.db.$executeRaw`
      INSERT INTO landing_page_stats (landing_page_id, day, leads)
      VALUES (${page.id}, ${utcDay()}, 1)
      ON DUPLICATE KEY UPDATE leads = leads + 1`;
    await this.cache.del(landingStatsKey(page.merchantId));
    return true;
  }
}

function utcDay(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}
