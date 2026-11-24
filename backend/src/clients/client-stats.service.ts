/**
 * The per-client order rollup behind the Clients section (migration 123).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ONE IDEMPOTENT PRIMITIVE: `sync(clientIds)` RE-DERIVES, IT NEVER INCREMENTS
 * ─────────────────────────────────────────────────────────────────────────────
 * Orders change status from a dozen places (call centre, bulk, API, landing
 * pages, imports, reset, soft-delete). A +1/-1 counter has to be right in every
 * one of them, forever, and Reset / back-to-pending / client re-assignment all
 * need an exact reverse. Instead, a client's numbers are RE-AGGREGATED from its
 * orders (idx_orders_client — a client has a handful of orders, not millions)
 * inside one transaction that holds a row lock on the client's stats row. So:
 *
 *   • two syncs of one client serialise; the second one sees the first's result;
 *   • a redundant call is free (an unchanged signature writes nothing and does
 *     not bump the cache);
 *   • a missed call is healed by the next call for that client or by the nightly
 *     `reconcile()`.
 *
 *   order write ──touchOrders(ids)──► buffer ──(150ms | 2000)──► sync(chunks)
 *
 * `touch*` is fire-and-forget and never throws into the caller: the order write
 * has already committed, and a rollup hiccup must not fail an order. It is
 * invoked from `OrderMoneyRollupService.touch`, which every order write path
 * already calls — so this needs no edits at those call sites.
 *
 * DEFINITIONS live in migration 123's header; they are encoded ONCE, in the
 * SQL below.
 */

import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';

export const CLIENTS_NS = 'clients';

const CHUNK = 200;
const FLUSH_MS = 150;
const FLUSH_AT = 2000;
const RECONCILE_EVERY_MS = 24 * 60 * 60 * 1000;
const RECONCILE_DAYS = 2;
const DEADLOCK_RETRIES = 3;
const BACKFILL_DELAY_MS = 8_000;
const BACKFILL_LOCK = 'clientstats:backfill';
const BACKFILL_LOCK_TTL = 6 * 60 * 60;
/** Sentinel `client_stats` row: id 0 is never a client. Its presence = backfilled. */
const READY_ID = 0n;

/**
 * THE definitions (see migration 123's header), written ONCE. The per-client
 * sync, the Agents pop-up and any future breakdown all select these, so a
 * number can never mean two things on two screens.
 */
export const ORDER_AGG = Prisma.sql`
  COUNT(*) AS total,
  SUM(o.status IN ('confirmed','wfd','dip','delivered','returned')) AS confirmed,
  SUM(o.status = 'cancelled') AS cancelled,
  SUM(o.status = 'delivered') AS delivered,
  SUM(o.status = 'returned') AS returned,
  SUM(o.status IN ('pending','processing','no_answer','delayed','confirmed','wfd','dip')) AS active,
  SUM(CASE WHEN o.status IN ('confirmed','wfd','dip','delivered')
           THEN COALESCE(o.final_total, o.grand_total) / IF(o.exchange_rate > 0, o.exchange_rate, 1)
           ELSE 0 END) AS cod_usd,
  SUM(CASE WHEN o.status = 'delivered'
           THEN COALESCE(o.final_total, o.grand_total) / IF(o.exchange_rate > 0, o.exchange_rate, 1)
           ELSE 0 END) AS sales_usd,
  MAX(o.id) AS last_id`;

/**
 * LOCAL-currency COD / Sales (migration 125). Needs `lo` = the LATEST order of the
 * group: its currency is the row's currency. An order in that currency is summed as
 * stored (its own frozen amount, no conversion); an order in another currency goes
 * through USD with ITS OWN frozen rate, then into the latest order's rate.
 */
export const ORDER_AGG_LOCAL = Prisma.sql`
  SUM(CASE WHEN o.status IN ('confirmed','wfd','dip','delivered')
           THEN COALESCE(o.final_total, o.grand_total)
                * IF(o.currency_code = lo.currency_code, 1, IF(o.exchange_rate > 0, lo.exchange_rate / o.exchange_rate, 1))
           ELSE 0 END) AS cod_local,
  SUM(CASE WHEN o.status = 'delivered'
           THEN COALESCE(o.final_total, o.grand_total)
                * IF(o.currency_code = lo.currency_code, 1, IF(o.exchange_rate > 0, lo.exchange_rate / o.exchange_rate, 1))
           ELSE 0 END) AS sales_local,
  lo.currency_code AS currency_code,
  lo.exchange_rate AS main_rate`;

/** Which orders count at all: live and not a duplicate. */
export const ORDER_AGG_WHERE = Prisma.sql`o.deleted_at IS NULL AND o.status <> 'duplicated'`;

export interface AggRow {
  client_id: bigint;
  merchant_id: bigint;
  total: bigint | number;
  confirmed: Prisma.Decimal | number | null;
  cancelled: Prisma.Decimal | number | null;
  delivered: Prisma.Decimal | number | null;
  returned: Prisma.Decimal | number | null;
  active: Prisma.Decimal | number | null;
  cod_usd: Prisma.Decimal | number | null;
  sales_usd: Prisma.Decimal | number | null;
  cod_local: Prisma.Decimal | number | null;
  sales_local: Prisma.Decimal | number | null;
  currency_code: string | null;
  main_rate: Prisma.Decimal | number | null;
  last_id: bigint;
}

interface Totals {
  total: number;
  confirmed: number;
  cancelled: number;
  delivered: number;
  returned: number;
  active: number;
  cod: Prisma.Decimal;
  sales: Prisma.Decimal;
  codLocal: Prisma.Decimal;
  salesLocal: Prisma.Decimal;
  /** Currency of the LATEST order; the local amounts are in it. */
  currency: string | null;
  /** That order's frozen rate (local per USD); only used to fold merchants into a client. */
  rate: Prisma.Decimal | null;
  lastOrderId: bigint | null;
  lastOrderAt: Date | null;
}

const D = Prisma.Decimal;
const num = (v: Prisma.Decimal | number | bigint | null | undefined): number =>
  v == null ? 0 : Number(v);
const dec = (v: Prisma.Decimal | number | null | undefined): Prisma.Decimal =>
  new D(v == null ? 0 : v.toString());

function emptyTotals(): Totals {
  return {
    total: 0,
    confirmed: 0,
    cancelled: 0,
    delivered: 0,
    returned: 0,
    active: 0,
    cod: new D(0),
    sales: new D(0),
    codLocal: new D(0),
    salesLocal: new D(0),
    currency: null,
    rate: null,
    lastOrderId: null,
    lastOrderAt: null,
  };
}

/** Pure — the flag columns derived from the counts. Exported for the spec. */
export function flagsOf(t: Pick<Totals, 'total' | 'cancelled' | 'active'>): {
  hasActive: 0 | 1;
  isJunk: 0 | 1;
} {
  return {
    hasActive: t.active > 0 ? 1 : 0,
    isJunk: t.total > 0 && t.cancelled === t.total ? 1 : 0,
  };
}

/** Cheap equality signature of one stats row, to skip no-op writes. */
function signature(t: Totals): string {
  return [
    t.total,
    t.confirmed,
    t.cancelled,
    t.delivered,
    t.returned,
    t.active,
    t.cod.toFixed(2),
    t.sales.toFixed(2),
    t.codLocal.toFixed(2),
    t.salesLocal.toFixed(2),
    t.currency ?? '',
    t.lastOrderId == null ? '' : String(t.lastOrderId),
    t.lastOrderAt ? t.lastOrderAt.getTime() : '',
  ].join('|');
}

@Injectable()
export class ClientStatsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ClientStatsService.name);
  private pendingOrders = new Set<string>();
  private pendingClients = new Set<string>();
  private timer: NodeJS.Timeout | null = null;
  private flushing: Promise<void> = Promise.resolve();
  private reconcileTimer: NodeJS.Timeout | null = null;
  private ready = false;
  private readyCheckedAt = 0;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  onModuleInit(): void {
    const kick = setTimeout(() => {
      void this.ensureBackfill().catch((e: Error) =>
        this.logger.error(`client stats backfill failed: ${e.message}`),
      );
    }, BACKFILL_DELAY_MS);
    kick.unref();
    this.reconcileTimer = setInterval(() => {
      void this.reconcile(RECONCILE_DAYS).catch((e: Error) =>
        this.logger.error(`client stats reconcile failed: ${e.message}`),
      );
    }, RECONCILE_EVERY_MS);
    this.reconcileTimer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.reconcileTimer) clearInterval(this.reconcileTimer);
    if (this.timer) clearTimeout(this.timer);
    await this.drain();
  }

  // ── write side ───────────────────────────────────────────────────────────

  /** Orders were written (call AFTER commit). Their clients get re-derived. */
  touchOrders(ids: ReadonlyArray<bigint | number | string>): void {
    for (const id of ids) this.pendingOrders.add(String(id));
    this.schedule();
  }

  /** Clients whose order set changed (e.g. an order moved to another client). */
  touchClients(ids: ReadonlyArray<bigint | number | string | null | undefined>): void {
    for (const id of ids) if (id != null) this.pendingClients.add(String(id));
    this.schedule();
  }

  private schedule(): void {
    if (this.pendingOrders.size + this.pendingClients.size >= FLUSH_AT) {
      void this.flush();
      return;
    }
    if (!this.timer) {
      this.timer = setTimeout(() => void this.flush(), FLUSH_MS);
      this.timer.unref();
    }
  }

  async drain(): Promise<void> {
    await this.flush();
    await this.flushing;
  }

  private flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const orderIds = [...this.pendingOrders];
    const clientIds = new Set(this.pendingClients);
    this.pendingOrders = new Set();
    this.pendingClients = new Set();
    if (orderIds.length === 0 && clientIds.size === 0) return this.flushing;
    this.flushing = this.flushing.then(async () => {
      try {
        for (let i = 0; i < orderIds.length; i += 1000) {
          const slice = orderIds.slice(i, i + 1000).map((x) => BigInt(x));
          const rows = await this.db.$queryRaw<Array<{ client_id: bigint }>>(
            Prisma.sql`SELECT DISTINCT client_id FROM orders
                        WHERE id IN (${Prisma.join(slice)}) AND client_id IS NOT NULL`,
          );
          for (const r of rows) clientIds.add(String(r.client_id));
        }
        const changed = await this.syncMany([...clientIds].map((x) => BigInt(x)));
        if (changed > 0) await this.cache.bumpVersion(CLIENTS_NS);
      } catch (e) {
        // The order write already committed; never fail it. Reconcile heals.
        this.logger.error(
          `client stats sync failed (${orderIds.length} order(s), ${clientIds.size} client(s)): ${(e as Error).message}`,
        );
      }
    });
    return this.flushing;
  }

  /** Sync in bounded chunks; returns how many clients' numbers actually moved. */
  async syncMany(ids: bigint[]): Promise<number> {
    let changed = 0;
    for (let i = 0; i < ids.length; i += CHUNK) {
      changed += await this.syncChunk(ids.slice(i, i + CHUNK));
    }
    return changed;
  }

  private async syncChunk(ids: bigint[]): Promise<number> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.sync(ids);
      } catch (e) {
        const msg = (e as Error).message ?? '';
        const deadlock = /deadlock|lock wait timeout|1213|1205/i.test(msg);
        if (!deadlock || attempt >= DEADLOCK_RETRIES) throw e;
        await new Promise((r) => setTimeout(r, 25 * (attempt + 1)));
      }
    }
  }

  /** THE primitive. Returns the number of clients whose numbers changed. */
  private async sync(ids: bigint[]): Promise<number> {
    if (ids.length === 0) return 0;
    const sorted = [...new Set(ids)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return this.db.$transaction(
      async (tx) => {
        // Make sure every real client has a stats row BEFORE locking, so the
        // lock below is a row lock and never a gap lock on a missing key.
        await tx.$executeRaw(Prisma.sql`
          INSERT IGNORE INTO client_stats (client_id)
          SELECT id FROM clients WHERE id IN (${Prisma.join(sorted)})`);

        const locked = await tx.$queryRaw<
          Array<
            Totals & {
              client_id: bigint;
              total: number;
              cod_usd: Prisma.Decimal;
              sales_usd: Prisma.Decimal;
              cod_local: Prisma.Decimal;
              sales_local: Prisma.Decimal;
              currency_code: string | null;
              last_order_id: bigint | null;
              last_order_at: Date | null;
            }
          >
        >(Prisma.sql`
          SELECT client_id, total, confirmed, cancelled, delivered, returned,
                 active, cod_usd, sales_usd, cod_local, sales_local, currency_code,
                 last_order_id, last_order_at
            FROM client_stats
           WHERE client_id IN (${Prisma.join(sorted)})
           ORDER BY client_id
             FOR UPDATE`);
        if (locked.length === 0) return 0;
        const liveIds = locked.map((r) => r.client_id);

        const agg = await tx.$queryRaw<AggRow[]>(Prisma.sql`
          SELECT o.client_id, o.merchant_id, ${ORDER_AGG}, ${ORDER_AGG_LOCAL}
            FROM orders o
            JOIN (SELECT o2.client_id, o2.merchant_id, MAX(o2.id) AS mid
                    FROM orders o2
                   WHERE o2.client_id IN (${Prisma.join(liveIds)})
                     AND o2.deleted_at IS NULL AND o2.status <> 'duplicated'
                   GROUP BY o2.client_id, o2.merchant_id) m
              ON m.client_id = o.client_id AND m.merchant_id = o.merchant_id
            JOIN orders lo ON lo.id = m.mid
           WHERE o.client_id IN (${Prisma.join(liveIds)})
             AND ${ORDER_AGG_WHERE}
           GROUP BY o.client_id, o.merchant_id, lo.currency_code, lo.exchange_rate`);

        // created_at of each (client, merchant)'s last order, one query.
        const lastIds = [...new Set(agg.map((r) => r.last_id))];
        const lastAt = new Map<string, Date>();
        if (lastIds.length) {
          const rows = await tx.$queryRaw<Array<{ id: bigint; created_at: Date }>>(
            Prisma.sql`SELECT id, created_at FROM orders WHERE id IN (${Prisma.join(lastIds)})`,
          );
          for (const r of rows) lastAt.set(String(r.id), r.created_at);
        }

        const oldMerchantRows = await tx.$queryRaw<
          Array<{
            client_id: bigint;
            merchant_id: bigint;
            total: number;
            confirmed: number;
            cancelled: number;
            delivered: number;
            returned: number;
            active: number;
            cod_usd: Prisma.Decimal;
            sales_usd: Prisma.Decimal;
            cod_local: Prisma.Decimal;
            sales_local: Prisma.Decimal;
            currency_code: string | null;
            last_order_id: bigint | null;
            last_order_at: Date | null;
          }>
        >(Prisma.sql`
          SELECT client_id, merchant_id, total, confirmed, cancelled, delivered,
                 returned, active, cod_usd, sales_usd, cod_local, sales_local,
                 currency_code, last_order_id, last_order_at
            FROM client_merchant_stats
           WHERE client_id IN (${Prisma.join(liveIds)})
           ORDER BY client_id, merchant_id
             FOR UPDATE`);

        // ── new numbers, in memory ────────────────────────────────────────
        const perMerchant = new Map<string, Totals>(); // `${client}|${merchant}`
        const perClient = new Map<string, Totals>();
        for (const id of liveIds) perClient.set(String(id), emptyTotals());

        for (const r of agg) {
          const t: Totals = {
            total: num(r.total),
            confirmed: num(r.confirmed),
            cancelled: num(r.cancelled),
            delivered: num(r.delivered),
            returned: num(r.returned),
            active: num(r.active),
            cod: dec(r.cod_usd).toDecimalPlaces(2),
            sales: dec(r.sales_usd).toDecimalPlaces(2),
            codLocal: dec(r.cod_local).toDecimalPlaces(2),
            salesLocal: dec(r.sales_local).toDecimalPlaces(2),
            currency: r.currency_code,
            rate: r.main_rate == null ? null : dec(r.main_rate),
            lastOrderId: r.last_id,
            lastOrderAt: lastAt.get(String(r.last_id)) ?? null,
          };
          perMerchant.set(`${r.client_id}|${r.merchant_id}`, t);
        }

        // Fold the merchants into their client. The client's currency is the one of
        // its LATEST order (the merchant row with the highest last order id); a
        // merchant row in another currency is converted through USD at ITS rate.
        const byClient = new Map<string, Totals[]>();
        for (const [k, t] of perMerchant) {
          const cid = k.split('|')[0];
          byClient.set(cid, [...(byClient.get(cid) ?? []), t]);
        }
        for (const [cid, list] of byClient) {
          const main = list.reduce((a, b) => (b.lastOrderId! > a.lastOrderId! ? b : a));
          const c = perClient.get(cid) ?? emptyTotals();
          c.currency = main.currency;
          c.rate = main.rate;
          const into = (v: Prisma.Decimal, t: Totals): Prisma.Decimal =>
            t.currency === main.currency || !t.rate || t.rate.lte(0) || !main.rate
              ? v
              : v.div(t.rate).mul(main.rate);
          for (const t of list) {
            c.total += t.total;
            c.confirmed += t.confirmed;
            c.cancelled += t.cancelled;
            c.delivered += t.delivered;
            c.returned += t.returned;
            c.active += t.active;
            c.cod = c.cod.plus(t.cod);
            c.sales = c.sales.plus(t.sales);
            c.codLocal = c.codLocal.plus(into(t.codLocal, t));
            c.salesLocal = c.salesLocal.plus(into(t.salesLocal, t));
            if (c.lastOrderId == null || t.lastOrderId! > c.lastOrderId) {
              c.lastOrderId = t.lastOrderId;
              c.lastOrderAt = t.lastOrderAt;
            }
          }
          c.codLocal = c.codLocal.toDecimalPlaces(2);
          c.salesLocal = c.salesLocal.toDecimalPlaces(2);
          perClient.set(cid, c);
        }

        // ── diff against what is stored ────────────────────────────────────
        const oldClient = new Map<string, Totals>();
        for (const r of locked) {
          oldClient.set(String(r.client_id), {
            total: num(r.total),
            confirmed: num(r.confirmed),
            cancelled: num(r.cancelled),
            delivered: num(r.delivered),
            returned: num(r.returned),
            active: num(r.active),
            cod: dec(r.cod_usd),
            sales: dec(r.sales_usd),
            codLocal: dec(r.cod_local),
            salesLocal: dec(r.sales_local),
            currency: r.currency_code,
            rate: null,
            lastOrderId: r.last_order_id,
            lastOrderAt: r.last_order_at,
          });
        }
        const oldPer = new Map<string, Totals>();
        for (const r of oldMerchantRows) {
          oldPer.set(`${r.client_id}|${r.merchant_id}`, {
            total: num(r.total),
            confirmed: num(r.confirmed),
            cancelled: num(r.cancelled),
            delivered: num(r.delivered),
            returned: num(r.returned),
            active: num(r.active),
            cod: dec(r.cod_usd),
            sales: dec(r.sales_usd),
            codLocal: dec(r.cod_local),
            salesLocal: dec(r.sales_local),
            currency: r.currency_code,
            rate: null,
            lastOrderId: r.last_order_id,
            lastOrderAt: r.last_order_at,
          });
        }

        const changedClients = new Set<string>();
        for (const [cid, t] of perClient) {
          const prev = oldClient.get(cid);
          if (!prev || signature(prev) !== signature(t)) changedClients.add(cid);
        }
        const merchantDirty = new Set<string>(); // clients whose merchant rows differ
        for (const [k, t] of perMerchant) {
          const prev = oldPer.get(k);
          if (!prev || signature(prev) !== signature(t)) merchantDirty.add(k.split('|')[0]);
        }
        for (const k of oldPer.keys()) {
          if (!perMerchant.has(k)) merchantDirty.add(k.split('|')[0]);
        }
        if (changedClients.size === 0 && merchantDirty.size === 0) return 0;

        // ── write ──────────────────────────────────────────────────────────
        if (merchantDirty.size) {
          const dirty = [...merchantDirty].map((x) => BigInt(x));
          await tx.$executeRaw(
            Prisma.sql`DELETE FROM client_merchant_stats WHERE client_id IN (${Prisma.join(dirty)})`,
          );
          const tuples: Prisma.Sql[] = [];
          for (const [k, t] of perMerchant) {
            const [cid, mid] = k.split('|');
            if (!merchantDirty.has(cid)) continue;
            const f = flagsOf(t);
            tuples.push(
              Prisma.sql`(${BigInt(mid)}, ${BigInt(cid)}, ${t.total}, ${t.confirmed}, ${t.cancelled}, ${t.delivered}, ${t.returned}, ${t.active}, ${t.cod}, ${t.sales}, ${t.codLocal}, ${t.salesLocal}, ${t.currency}, ${f.hasActive}, ${f.isJunk}, ${t.lastOrderId}, ${t.lastOrderAt})`,
            );
          }
          for (let i = 0; i < tuples.length; i += 500) {
            await tx.$executeRaw(Prisma.sql`
              INSERT INTO client_merchant_stats
                (merchant_id, client_id, total, confirmed, cancelled, delivered,
                 returned, active, cod_usd, sales_usd, cod_local, sales_local,
                 currency_code, has_active, is_junk, last_order_id, last_order_at)
              VALUES ${Prisma.join(tuples.slice(i, i + 500))}`);
          }
        }
        for (const cid of changedClients) {
          const t = perClient.get(cid)!;
          const f = flagsOf(t);
          await tx.$executeRaw(Prisma.sql`
            UPDATE client_stats
               SET total = ${t.total}, confirmed = ${t.confirmed},
                   cancelled = ${t.cancelled}, delivered = ${t.delivered},
                   returned = ${t.returned}, active = ${t.active},
                   cod_usd = ${t.cod}, sales_usd = ${t.sales},
                   cod_local = ${t.codLocal}, sales_local = ${t.salesLocal},
                   currency_code = ${t.currency},
                   has_active = ${f.hasActive}, is_junk = ${f.isJunk},
                   last_order_id = ${t.lastOrderId}, last_order_at = ${t.lastOrderAt}
             WHERE client_id = ${BigInt(cid)}`);
        }
        return new Set([...changedClients, ...merchantDirty]).size;
      },
      { timeout: 20_000, maxWait: 10_000 },
    );
  }

  // ── readiness / backfill / reconcile ─────────────────────────────────────

  /**
   * True once the full backfill completed. Until then the rollup holds only the
   * clients written since deploy, and serving it would show partial lists.
   * The marker is a DB row (survives Redis flush and restart); a negative answer
   * is re-checked every 30s so a backfill finishing elsewhere is picked up.
   */
  async isReady(): Promise<boolean> {
    if (this.ready) return true;
    if (Date.now() - this.readyCheckedAt < 30_000) return false;
    this.readyCheckedAt = Date.now();
    try {
      const r = await this.db.$queryRaw<Array<{ n: number }>>(
        Prisma.sql`SELECT 1 AS n FROM client_stats WHERE client_id = ${READY_ID} LIMIT 1`,
      );
      this.ready = r.length > 0;
    } catch {
      this.ready = false;
    }
    return this.ready;
  }

  async ensureBackfill(): Promise<void> {
    if (await this.isReady()) return;
    const won = await this.cache.setNx(BACKFILL_LOCK, '1', BACKFILL_LOCK_TTL);
    if (!won) return;
    this.logger.warn('client stats not backfilled — running full backfill in the background');
    const t = Date.now();
    try {
      const r = await this.reconcile(null);
      this.logger.warn(
        `client stats backfill done: ${r.scanned} client(s) in ${((Date.now() - t) / 1000).toFixed(1)}s`,
      );
    } finally {
      await this.cache.del(BACKFILL_LOCK);
    }
  }

  /**
   * Re-sync every client touched by an order updated in the last `days` days (or
   * EVERY client when `days` is null — the backfill). Cold path, keyset-paged,
   * safe against live traffic because each page goes through the locking sync.
   */
  async reconcile(days: number | null): Promise<{ scanned: number; fixed: number }> {
    let scanned = 0;
    let fixed = 0;
    if (days === null) {
      let after = 0n;
      for (;;) {
        const page = await this.db.$queryRaw<Array<{ id: bigint }>>(
          Prisma.sql`SELECT id FROM clients WHERE id > ${after} ORDER BY id LIMIT ${CHUNK}`,
        );
        if (page.length === 0) break;
        const ids = page.map((r) => r.id);
        fixed += await this.syncChunk(ids);
        scanned += ids.length;
        after = ids[ids.length - 1];
      }
      await this.db.$executeRaw(Prisma.sql`
        INSERT IGNORE INTO client_stats (client_id, is_hidden) VALUES (${READY_ID}, 1)`);
      this.ready = true;
    } else {
      const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      let after = 0n;
      for (;;) {
        const page = await this.db.$queryRaw<Array<{ client_id: bigint }>>(
          Prisma.sql`SELECT DISTINCT client_id FROM orders
                      WHERE updated_at >= ${since} AND client_id IS NOT NULL AND client_id > ${after}
                      ORDER BY client_id LIMIT ${CHUNK}`,
        );
        if (page.length === 0) break;
        const ids = page.map((r) => r.client_id);
        fixed += await this.syncChunk(ids);
        scanned += ids.length;
        after = ids[ids.length - 1];
      }
    }
    if (fixed > 0) {
      if (days !== null) this.logger.warn(`client stats reconcile corrected ${fixed} client(s)`);
      await this.cache.bumpVersion(CLIENTS_NS);
    } else if (days === null) {
      await this.cache.bumpVersion(CLIENTS_NS);
    }
    return { scanned, fixed };
  }
}
