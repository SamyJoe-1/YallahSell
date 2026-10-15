import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { AdminMutationsService } from './admin.mutations.service';
import {
  ExchangeRateHistoryRowModel,
  ExchangeRateSyncResultModel,
} from './admin.models';

interface Feed {
  name: string;
  /** Units of `CODE` per 1 USD, keyed by UPPERCASE ISO code. */
  rates: Map<string, number>;
}

/**
 * Pulls live exchange rates from a free public feed and applies them to the
 * countries — on a schedule (twice a day) and on demand (the "Sync rates"
 * button). Both go through `AdminMutationsService.applyRateChanges`, the one
 * write path that also writes the history row.
 *
 * FEEDS (no key, no quota we will ever approach — a handful of calls a day):
 *   1. open.er-api.com         — daily-updated, all fiat currencies
 *   2. @fawazahmed0/currency-api on jsDelivr — community mirror, the fallback
 * The second is only asked when the first fails or does not cover every
 * currency in use; a rate is never mixed across feeds in one run.
 *
 * Every move is applied, however large (owner's call); each one is in the
 * history with old → new, so a bad feed value is visible and reversible.
 *
 * SCHEDULE: an interval, not `@nestjs/schedule` (not a dependency; doctrine
 * §2.4) — same shape as QsCronService. A Redis `SET NX EX` slot (12 h) makes it
 * twice a day, survives restarts, and lets exactly one of N replicas run it. A
 * failed run releases the slot so the next tick retries.
 */
@Injectable()
export class AdminRateSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AdminRateSyncService.name);
  private static readonly TICK_MS = 15 * 60_000;
  private static readonly SLOT_KEY = 'fx:sync:slot';
  private static readonly SLOT_TTL_S = 12 * 3600;
  private static readonly HOLD_PCT = 25;
  private static readonly FETCH_TIMEOUT_MS = 10_000;
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly writes: AdminMutationsService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.tick(), AdminRateSyncService.TICK_MS);
    this.timer.unref();
    // First check shortly after boot rather than after a full tick.
    setTimeout(() => void this.tick(), 30_000).unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    try {
      const got = await this.cache.setNx(
        AdminRateSyncService.SLOT_KEY,
        new Date().toISOString(),
        AdminRateSyncService.SLOT_TTL_S,
      );
      if (!got) return;
      const res = await this.run('auto', null);
      if (!res.ok) {
        // Nothing was applied — free the slot so the next tick retries.
        await this.cache.del(AdminRateSyncService.SLOT_KEY).catch(() => undefined);
      }
    } catch (e) {
      // Redis down: setNx throws. Skip the tick; never run unlocked on a timer.
      this.logger.warn(`Rate sync tick skipped: ${(e as Error).message}`);
    }
  }

  async run(
    source: 'auto' | 'sync',
    actorId: bigint | null,
  ): Promise<ExchangeRateSyncResultModel> {
    if (this.running) {
      return {
        ok: false,
        updated: 0,
        unchanged: 0,
        notes: [],
        message: 'A sync is already running.',
      };
    }
    this.running = true;
    try {
      return await this.runInner(source, actorId);
    } finally {
      this.running = false;
    }
  }

  private async runInner(
    source: 'auto' | 'sync',
    actorId: bigint | null,
  ): Promise<ExchangeRateSyncResultModel> {
    const countries = await this.db.country.findMany({
      where: { deletedAt: null },
      select: { id: true, nameEn: true, currencyCode: true, exchangeRate: true },
    });

    const feed = await this.fetchFeed(
      countries.map((c) => c.currencyCode.toUpperCase()),
    );
    if (!feed) {
      this.logger.error('Rate sync: no feed answered.');
      return {
        ok: false,
        updated: 0,
        unchanged: 0,
        notes: [],
        message: 'Could not reach any rate feed. Nothing was changed.',
      };
    }

    const notes: string[] = [];
    const changes: Array<{
      countryId: number;
      currencyCode: string;
      newRate: Prisma.Decimal;
    }> = [];
    let unchanged = 0;

    for (const c of countries) {
      const code = c.currencyCode.toUpperCase();
      const raw = feed.rates.get(code);
      if (raw === undefined || !Number.isFinite(raw) || raw <= 0) {
        notes.push(`${c.nameEn} (${code}): not offered by ${feed.name} — left as is.`);
        continue;
      }
      const next = new Prisma.Decimal(raw).toDecimalPlaces(6);
      if (next.lessThanOrEqualTo(0)) {
        notes.push(`${c.nameEn} (${code}): rate rounds to zero — left as is.`);
        continue;
      }
      if (next.equals(c.exchangeRate)) {
        unchanged++;
        continue;
      }
      changes.push({ countryId: c.id, currencyCode: code, newRate: next });
    }

    const applied = await this.writes.applyRateChanges(
      changes,
      source,
      feed.name,
      actorId,
    );
    // Rows that changed under us between read and write count as unchanged.
    unchanged += changes.length - applied.length;

    const message =
      applied.length > 0
        ? `Updated ${applied.length} rate${applied.length === 1 ? '' : 's'} from ${feed.name}.`
        : `Rates already current (checked against ${feed.name}).`;
    this.logger.log(`Rate sync (${source}): ${message} ${notes.length} note(s).`);
    return {
      ok: true,
      provider: feed.name,
      updated: applied.length,
      unchanged,
      notes,
      message,
    };
  }

  /** Primary first, fallback second; the first that covers a code wins whole. */
  private async fetchFeed(codes: string[]): Promise<Feed | null> {
    const need = codes.filter((c) => c !== 'USD');
    const feeds: Array<() => Promise<Feed>> = [
      () => this.fromErApi(),
      () => this.fromFawaz(),
    ];
    let partial: Feed | null = null;
    for (const load of feeds) {
      try {
        const f = await load();
        if (need.every((c) => f.rates.has(c))) return f;
        partial ??= f;
      } catch (e) {
        this.logger.warn(`Rate feed failed: ${(e as Error).message}`);
      }
    }
    return partial;
  }

  private async getJson(url: string): Promise<unknown> {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(AdminRateSyncService.FETCH_TIMEOUT_MS),
      headers: { accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
    return res.json();
  }

  private async fromErApi(): Promise<Feed> {
    const body = (await this.getJson('https://open.er-api.com/v6/latest/USD')) as {
      result?: string;
      rates?: Record<string, number>;
    };
    if (body.result !== 'success' || !body.rates) {
      throw new Error('open.er-api.com: unexpected payload');
    }
    return {
      name: 'open.er-api.com',
      rates: new Map(
        Object.entries(body.rates).map(([k, v]) => [k.toUpperCase(), Number(v)]),
      ),
    };
  }

  private async fromFawaz(): Promise<Feed> {
    const body = (await this.getJson(
      'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json',
    )) as { usd?: Record<string, number> };
    if (!body.usd) throw new Error('currency-api: unexpected payload');
    return {
      name: 'fawazahmed0/currency-api',
      rates: new Map(
        Object.entries(body.usd).map(([k, v]) => [k.toUpperCase(), Number(v)]),
      ),
    };
  }

  /**
   * History, newest first. Bounded: `limit` is clamped to 500, and every query
   * is served by idx_erh_country_time / idx_erh_time. Names come from two small
   * batched lookups, never one query per row.
   */
  async history(
    countryId?: number,
    limit?: number,
  ): Promise<ExchangeRateHistoryRowModel[]> {
    const take = Math.min(Math.max(limit ?? 100, 1), 500);
    const rows = await this.db.exchangeRateHistory.findMany({
      where: countryId ? { countryId } : undefined,
      orderBy: [{ changedAt: 'desc' }, { id: 'desc' }],
      take,
    });
    if (rows.length === 0) return [];

    const cids = [...new Set(rows.map((r) => r.countryId))];
    const uids = [
      ...new Set(rows.map((r) => r.changedBy).filter((v): v is bigint => v !== null)),
    ];
    const [countries, users] = await Promise.all([
      this.db.country.findMany({
        where: { id: { in: cids } },
        select: { id: true, nameEn: true, code: true },
      }),
      uids.length
        ? this.prisma.user.findMany({
            where: { id: { in: uids } },
            select: { id: true, firstName: true, lastName: true },
          })
        : Promise.resolve([]),
    ]);
    const cBy = new Map(countries.map((c) => [c.id, c]));
    const uBy = new Map(
      users.map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim()]),
    );

    return rows.map((r) => ({
      id: String(r.id),
      countryId: r.countryId,
      countryName: cBy.get(r.countryId)?.nameEn ?? `#${r.countryId}`,
      countryCode: (cBy.get(r.countryId)?.code ?? '').toUpperCase(),
      currencyCode: r.currencyCode,
      oldRate: r.oldRate.toFixed(6),
      newRate: r.newRate.toFixed(6),
      source: r.source,
      provider: r.provider ?? undefined,
      changedByName: r.changedBy !== null ? uBy.get(r.changedBy) : undefined,
      changedAt: r.changedAt.toISOString(),
    }));
  }
}
