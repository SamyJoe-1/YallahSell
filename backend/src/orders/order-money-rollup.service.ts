/**
 * The pre-summed money behind the Revenue / Earnings / Returns cards on
 * `/orders` (migration 074).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY IT EXISTS
 * ─────────────────────────────────────────────────────────────────────────────
 * The cards used to be a live `GROUP BY` over every order in the window. The
 * sums need money columns no index covers, so the cost scaled with the order
 * count, and every status change wiped the cache in front of it. Now a read is
 * a small indexed SUM over `order_money_daily` — flat in the number of orders —
 * and a write moves the numbers by a DELTA, so they update the moment a batch
 * lands.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * HOW IT STAYS EXACT (no triggers, one idempotent primitive)
 * ─────────────────────────────────────────────────────────────────────────────
 * `order_money_snap` holds each live order's CURRENT contribution. `sync(ids)`
 * re-derives that contribution from the real order row, diffs it against the
 * stored snapshot, applies only the difference to `order_money_daily`, and
 * stores the new snapshot — all in one transaction that holds `FOR UPDATE` on
 * the order rows, so two syncs of one order serialise and the second sees
 * delta 0. Because it recomputes from the source of truth rather than trusting
 * the caller to say what changed, it is safe to call from ANY write path, any
 * number of times, in any order: a redundant call is free, a missed call is
 * healed by the next call for that order or by `reconcile()`.
 *
 *   write path ──touch(ids)──► in-process buffer ──(150ms or 2000 ids)──►
 *     sync(chunks of 500) ──► bump `ordmoney` version (ONLY if a row moved)
 *
 * `touch` is fire-and-forget and never throws into the caller: the order write
 * has already committed, and a rollup hiccup must not fail an order. The cost
 * of that choice is bounded — the window between commit and flush is ~150ms,
 * and `reconcile()` (nightly + on demand) re-syncs every order of the last two
 * days and every snapshot that no longer matches, so a crash in that window
 * heals itself.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * DAY BOUNDARY
 * ─────────────────────────────────────────────────────────────────────────────
 * `day` is the SERVER-LOCAL calendar date of `created_at` — computed here in
 * JS with the same getFullYear/getMonth/getDate arithmetic `resolveDateWindow`
 * uses for the table's presets, so a card and its table cover identical rows.
 * Changing the server's timezone shifts that boundary: run
 * `npm run order-money:rebuild` afterwards.
 */

import { Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { ClientStatsService } from '../clients/client-stats.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { type RollupGroup } from './order-money-summary';
import { ORDER_MONEY_NS } from './orders.cache';

const D = Prisma.Decimal;
type Dec = Prisma.Decimal;
const ZERO = new D(0);

/** Orders per sync transaction — bounds lock time and statement size. */
const CHUNK = 500;
/** Flush the in-process buffer after this long, or as soon as it holds this many. */
const FLUSH_MS = 150;
const FLUSH_AT = 2000;
const RECONCILE_EVERY_MS = 24 * 60 * 60 * 1000;
const RECONCILE_DAYS = 2;
const DEADLOCK_RETRIES = 3;
const BACKFILL_DELAY_MS = 5_000;
const BACKFILL_LOCK = 'ordmoney:backfill';
const BACKFILL_LOCK_TTL = 6 * 60 * 60;
/** Sentinel snapshot row: `order_id = 0` is never a real order. Its presence = backfilled. */
const READY_ID = 0n;

interface OrderRow {
  id: bigint;
  created_at: Date;
  merchant_id: bigint;
  agent_id: bigint | null;
  country_id: number;
  type: string;
  status: string;
  currency_code: string;
  exchange_rate: Dec;
  grand_total: Dec;
  primary_cost_total: Dec;
  lift_cost_total: Dec;
  free_gift_cost: Dec;
  delivery_fee: Dec;
  callcenter_fee: Dec;
  rto_fee: Dec;
  fees_total: Dec | null;
  /** 130 — the agency that pays the fees (frozen); the merchant-facing figures carry none of them. */
  fee_payer_id?: bigint | null;
  finance_managed: number | boolean;
  payment: string;
  deleted_at: Date | null;
}

interface Snap {
  day: string;
  merchantId: bigint;
  agentId: bigint;
  countryId: number;
  type: string;
  status: string;
  currencyCode: string;
  exchangeRate: Dec;
  grand: Dec;
  margin: Dec;
  retFees: Dec;
}

interface SnapRow {
  order_id: bigint;
  day: Date | string;
  merchant_id: bigint;
  agent_id: bigint;
  country_id: number;
  type: string;
  status: string;
  currency_code: string;
  exchange_rate: Dec;
  grand: Dec;
  margin: Dec;
  ret_fees: Dec;
}

interface Bucket {
  key: string;
  day: string;
  merchantId: bigint;
  agentId: bigint;
  countryId: number;
  type: string;
  status: string;
  currencyCode: string;
  exchangeRate: Dec;
  orders: number;
  grand: Dec;
  margin: Dec;
  retFees: Dec;
}

/** Server-local `YYYY-MM-DD` — the SAME arithmetic as `resolveDateWindow`. */
export function localDay(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${dd}`;
}

/** Local-midnight check: only whole-day windows can be answered from the rollup. */
export function isLocalMidnight(d: Date): boolean {
  return (
    d.getHours() === 0 &&
    d.getMinutes() === 0 &&
    d.getSeconds() === 0 &&
    d.getMilliseconds() === 0
  );
}

/** Pure: the contribution one order row makes. Exported for the spec. */
export function snapOf(o: OrderRow): Snap | null {
  if (o.deleted_at) return null;
  const n = (v: Dec | null): Dec => v ?? ZERO;
  // 130 — when an agency pays the fees, the merchant-facing margin carries none
  // of them (orders.fees_total / delivery_fee keep the TRUE fees for platform reports).
  const payerPays = o.fee_payer_id != null;
  const fees = payerPays ? ZERO : n(o.fees_total);
  const deliveryFee = payerPays ? ZERO : o.delivery_fee;
  const callcenterFee = payerPays ? ZERO : o.callcenter_fee;
  const rtoFee = payerPays ? ZERO : o.rto_fee;
  // 080: a delivered Payment-ON order earns nothing until "Set as paid", so it
  // contributes no margin to Total Earnings yet (its count still feeds the rate).
  const awaitingPayment =
    o.status === 'delivered' && !!o.finance_managed && o.payment === 'unpaid';
  return {
    day: localDay(o.created_at),
    merchantId: o.merchant_id,
    agentId: o.agent_id ?? 0n,
    countryId: o.country_id,
    type: o.type,
    status: o.status,
    currencyCode: o.currency_code,
    exchangeRate: o.exchange_rate,
    grand: o.grand_total,
    margin: awaitingPayment
      ? ZERO
      : o.grand_total
          .minus(o.primary_cost_total)
          .minus(o.lift_cost_total)
          .minus(o.free_gift_cost)
          .minus(deliveryFee)
          .minus(callcenterFee)
          .minus(rtoFee)
          .minus(fees),
    retFees: rtoFee.plus(fees),
  };
}

function bucketKey(s: Snap): string {
  return [
    s.day,
    s.merchantId,
    s.agentId,
    s.countryId,
    s.type,
    s.status,
    s.currencyCode,
    s.exchangeRate.toFixed(6),
  ].join('|');
}

function sameSnap(a: Snap, b: Snap): boolean {
  return (
    bucketKey(a) === bucketKey(b) &&
    a.grand.eq(b.grand) &&
    a.margin.eq(b.margin) &&
    a.retFees.eq(b.retFees)
  );
}

function addTo(map: Map<string, Bucket>, s: Snap, sign: 1 | -1): void {
  const key = bucketKey(s);
  let b = map.get(key);
  if (!b) {
    b = {
      key,
      day: s.day,
      merchantId: s.merchantId,
      agentId: s.agentId,
      countryId: s.countryId,
      type: s.type,
      status: s.status,
      currencyCode: s.currencyCode,
      exchangeRate: s.exchangeRate,
      orders: 0,
      grand: ZERO,
      margin: ZERO,
      retFees: ZERO,
    };
    map.set(key, b);
  }
  b.orders += sign;
  b.grand = sign === 1 ? b.grand.plus(s.grand) : b.grand.minus(s.grand);
  b.margin = sign === 1 ? b.margin.plus(s.margin) : b.margin.minus(s.margin);
  b.retFees = sign === 1 ? b.retFees.plus(s.retFees) : b.retFees.minus(s.retFees);
}

/**
 * Pure: the per-bucket DELTAS that move the rollup from the old snapshots to the
 * new ones, plus which orders changed. Buckets that net to zero are dropped.
 */
export function diffSnaps(
  oldBy: Map<string, Snap>,
  newBy: Map<string, Snap | null>,
): { deltas: Bucket[]; changed: string[] } {
  const buckets = new Map<string, Bucket>();
  const changed: string[] = [];
  for (const [id, next] of newBy) {
    const prev = oldBy.get(id) ?? null;
    if (prev && next && sameSnap(prev, next)) continue;
    if (!prev && !next) continue;
    changed.push(id);
    if (prev) addTo(buckets, prev, -1);
    if (next) addTo(buckets, next, 1);
  }
  const deltas = [...buckets.values()]
    .filter((b) => b.orders !== 0 || !b.grand.isZero() || !b.margin.isZero() || !b.retFees.isZero())
    .sort((a, b) => (a.key < b.key ? -1 : 1));
  return { deltas, changed };
}

export interface RollupScope {
  /** Non-staff viewer: rows where this user is the merchant OR the agent. */
  viewerId?: bigint | null;
  merchantId?: bigint | null;
  /** Merchant filter: any of these (empty/absent = no constraint). */
  merchantIds?: bigint[] | null;
  /** In-house partition (Cold Orders): only these merchants… */
  merchantIn?: bigint[] | null;
  /** …or everyone but these (the normal queue). Empty = no constraint. */
  merchantNotIn?: bigint[] | null;
  agentId?: bigint | null;
  unassigned?: boolean;
  countryId?: number | null;
  type?: string | null;
  /** Inclusive first day / exclusive end day, `YYYY-MM-DD`. */
  fromDay?: string | null;
  toDay?: string | null;
}

@Injectable()
export class OrderMoneyRollupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrderMoneyRollupService.name);
  private pending = new Set<string>();
  private timer: NodeJS.Timeout | null = null;
  private flushing: Promise<void> = Promise.resolve();
  private reconcileTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    // 123 — every order write already calls `touch`, so the per-client stats ride
    // the same hook instead of 12 call sites each learning a second one.
    @Optional() private readonly clientStats?: ClientStatsService,
  ) {}

  onModuleInit(): void {
    // First boot after migration 074 (or after the table was emptied): the
    // rollup knows only the orders written since deploy, so it must NOT serve
    // reads until a full backfill has completed. Kick it off in the background;
    // until it finishes, `OrdersService.moneySummary` answers from the live scan.
    const kick = setTimeout(() => {
      void this.ensureBackfill().catch((e: Error) =>
        this.logger.error(`order money backfill failed: ${e.message}`),
      );
    }, BACKFILL_DELAY_MS);
    kick.unref();
    // Daily drift sweep. Idempotent, so several instances each running it is
    // harmless (just redundant). `unref` so it never holds the process open.
    this.reconcileTimer = setInterval(() => {
      void this.reconcile(RECONCILE_DAYS).catch((e: Error) =>
        this.logger.error(`order money reconcile failed: ${e.message}`),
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

  /**
   * Tell the rollup these orders were written. Call it AFTER the write has
   * committed, beside the existing REPORTS/INSIGHTS cache bumps. Cheap and
   * synchronous (a Set insert); the work happens in the background.
   */
  touch(ids: ReadonlyArray<bigint | number | string>): void {
    this.clientStats?.touchOrders(ids);
    for (const id of ids) this.pending.add(String(id));
    if (this.pending.size >= FLUSH_AT) {
      void this.flush();
      return;
    }
    if (!this.timer) {
      this.timer = setTimeout(() => void this.flush(), FLUSH_MS);
      this.timer.unref();
    }
  }

  /** Resolves when everything touched so far has been applied (tests, shutdown). */
  async drain(): Promise<void> {
    await this.flush();
    await this.flushing;
  }

  private flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const ids = [...this.pending];
    this.pending = new Set();
    if (ids.length === 0) return this.flushing;
    // Serialise flushes within this process so two never interleave on the
    // same buckets; cross-process safety is the FOR UPDATE inside `sync`.
    this.flushing = this.flushing.then(async () => {
      try {
        const changed = await this.syncMany(ids.map((i) => BigInt(i)));
        if (changed > 0) await this.cache.bumpVersion(ORDER_MONEY_NS);
      } catch (e) {
        // The order write already committed; never fail it. Reconcile heals.
        this.logger.error(
          `order money sync failed for ${ids.length} order(s): ${(e as Error).message}`,
        );
      }
    });
    return this.flushing;
  }

  /** Sync in bounded chunks; returns how many orders actually moved the rollup. */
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

  /**
   * THE primitive. One transaction: lock the orders, read them and their
   * snapshots, apply the difference. Returns the number of orders whose
   * contribution changed.
   */
  private async sync(ids: bigint[]): Promise<number> {
    if (ids.length === 0) return 0;
    const sorted = [...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return this.db.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<OrderRow[]>(Prisma.sql`
          SELECT id, created_at, merchant_id, agent_id, country_id, type, status,
                 currency_code, exchange_rate, grand_total, primary_cost_total,
                 lift_cost_total, free_gift_cost, delivery_fee, callcenter_fee,
                 rto_fee, fees_total, fee_payer_id, finance_managed, payment, deleted_at
            FROM orders
           WHERE id IN (${Prisma.join(sorted)})
           ORDER BY id
             FOR UPDATE`);
        const snapRows = await tx.$queryRaw<SnapRow[]>(Prisma.sql`
          SELECT order_id, day, merchant_id, agent_id, country_id, type, status,
                 currency_code, exchange_rate, grand, margin, ret_fees
            FROM order_money_snap
           WHERE order_id IN (${Prisma.join(sorted)})
           ORDER BY order_id
             FOR UPDATE`);

        const oldBy = new Map<string, Snap>();
        for (const r of snapRows) {
          oldBy.set(String(r.order_id), {
            day: typeof r.day === 'string' ? r.day.slice(0, 10) : localDay(r.day),
            merchantId: r.merchant_id,
            agentId: r.agent_id,
            countryId: r.country_id,
            type: r.type,
            status: r.status,
            currencyCode: r.currency_code,
            exchangeRate: r.exchange_rate,
            grand: r.grand,
            margin: r.margin,
            retFees: r.ret_fees,
          });
        }
        // An id with no order row (hard-deleted) is treated as "no contribution".
        const newBy = new Map<string, Snap | null>();
        for (const id of sorted) newBy.set(String(id), null);
        for (const o of rows) newBy.set(String(o.id), snapOf(o));

        const { deltas, changed } = diffSnaps(oldBy, newBy);
        if (changed.length === 0) return 0;

        if (deltas.length) {
          const tuples = deltas.map(
            (b) =>
              Prisma.sql`(${b.day}, ${b.merchantId}, ${b.agentId}, ${b.countryId}, ${b.type}, ${b.status}, ${b.currencyCode}, ${b.exchangeRate}, ${b.orders}, ${b.grand}, ${b.margin}, ${b.retFees})`,
          );
          await tx.$executeRaw(Prisma.sql`
            INSERT INTO order_money_daily
              (day, merchant_id, agent_id, country_id, type, status, currency_code,
               exchange_rate, orders, grand, margin, ret_fees)
            VALUES ${Prisma.join(tuples)}
            ON DUPLICATE KEY UPDATE
              orders   = orders   + VALUES(orders),
              grand    = grand    + VALUES(grand),
              margin   = margin   + VALUES(margin),
              ret_fees = ret_fees + VALUES(ret_fees)`);
        }

        const keep: Array<[string, Snap]> = [];
        const drop: bigint[] = [];
        for (const id of changed) {
          const next = newBy.get(id);
          if (next) keep.push([id, next]);
          else drop.push(BigInt(id));
        }
        if (keep.length) {
          const tuples = keep.map(
            ([id, s]) =>
              Prisma.sql`(${BigInt(id)}, ${s.day}, ${s.merchantId}, ${s.agentId}, ${s.countryId}, ${s.type}, ${s.status}, ${s.currencyCode}, ${s.exchangeRate}, ${s.grand}, ${s.margin}, ${s.retFees})`,
          );
          await tx.$executeRaw(Prisma.sql`
            INSERT INTO order_money_snap
              (order_id, day, merchant_id, agent_id, country_id, type, status,
               currency_code, exchange_rate, grand, margin, ret_fees)
            VALUES ${Prisma.join(tuples)}
            ON DUPLICATE KEY UPDATE
              day = VALUES(day), merchant_id = VALUES(merchant_id),
              agent_id = VALUES(agent_id), country_id = VALUES(country_id),
              type = VALUES(type), status = VALUES(status),
              currency_code = VALUES(currency_code),
              exchange_rate = VALUES(exchange_rate), grand = VALUES(grand),
              margin = VALUES(margin), ret_fees = VALUES(ret_fees)`);
        }
        if (drop.length) {
          await tx.$executeRaw(
            Prisma.sql`DELETE FROM order_money_snap WHERE order_id IN (${Prisma.join(drop)})`,
          );
        }
        return changed.length;
      },
      { timeout: 20_000, maxWait: 10_000 },
    );
  }

  // ── readiness / backfill ─────────────────────────────────────────────────

  private ready = false;
  private readyCheckedAt = 0;

  /**
   * True once a full backfill has completed. Until then the rollup holds only
   * the orders written since it was deployed, and serving it would show partial
   * totals (the 2026-10-14 production incident: "15 orders", Earnings $0).
   * The marker is a DB row, so it survives a Redis flush and a restart; a
   * negative answer is re-checked every 30s so a backfill finishing on another
   * instance is picked up without a restart.
   */
  async isReady(): Promise<boolean> {
    if (this.ready) return true;
    if (Date.now() - this.readyCheckedAt < 30_000) return false;
    this.readyCheckedAt = Date.now();
    try {
      const r = await this.db.$queryRaw<Array<{ n: number }>>(
        Prisma.sql`SELECT 1 AS n FROM order_money_snap WHERE order_id = ${READY_ID} LIMIT 1`,
      );
      this.ready = r.length > 0;
    } catch {
      this.ready = false; // table missing / DB hiccup → safe path (live scan)
    }
    return this.ready;
  }

  private async markReady(): Promise<void> {
    await this.db.$executeRaw(Prisma.sql`
      INSERT IGNORE INTO order_money_snap
        (order_id, day, merchant_id, agent_id, country_id, type, status,
         currency_code, exchange_rate, grand, margin, ret_fees)
      VALUES (${READY_ID}, '1970-01-01', 0, 0, 0, 'ready', 'ready', 'XXX', 1, 0, 0, 0)`);
    this.ready = true;
  }

  /**
   * Full backfill if the marker is missing. One instance wins the lock; the
   * rest skip and keep serving the live scan until they see the marker.
   */
  async ensureBackfill(): Promise<void> {
    if (await this.isReady()) return;
    const won = await this.cache.setNx(BACKFILL_LOCK, '1', BACKFILL_LOCK_TTL);
    if (!won) return;
    this.logger.warn('order money rollup not backfilled — running full backfill in the background');
    const t = Date.now();
    try {
      const r = await this.reconcile(null);
      this.logger.warn(
        `order money backfill done: ${r.scanned} order(s) in ${((Date.now() - t) / 1000).toFixed(1)}s`,
      );
    } finally {
      await this.cache.del(BACKFILL_LOCK);
    }
  }

  // ── reconcile / backfill ─────────────────────────────────────────────────

  /**
   * Re-sync every order created in the last `days` days (or ALL orders when
   * `days` is null — the backfill) and every snapshot in that range, whether or
   * not the order still exists. Cold path: keyset-paged, bounded memory, and
   * safe to run against live traffic because each page goes through the same
   * locking `sync`. Bumps the cache version only if something actually moved.
   */
  async reconcile(days: number | null): Promise<{ scanned: number; fixed: number }> {
    const from =
      days === null
        ? null
        : new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() - (days - 1));
    let scanned = 0;
    let fixed = 0;

    let after = 0n;
    for (;;) {
      const page = await this.db.$queryRaw<Array<{ id: bigint }>>(
        from
          ? Prisma.sql`SELECT id FROM orders WHERE created_at >= ${from} AND id > ${after} ORDER BY id LIMIT ${CHUNK}`
          : Prisma.sql`SELECT id FROM orders WHERE id > ${after} ORDER BY id LIMIT ${CHUNK}`,
      );
      if (page.length === 0) break;
      const ids = page.map((r) => r.id);
      fixed += await this.syncChunk(ids);
      scanned += ids.length;
      after = ids[ids.length - 1];
    }

    // Snapshots whose order is gone or archived are handled by the pass above
    // when the row still exists; the ones with NO order row are swept here.
    let snapAfter = 0n;
    for (;;) {
      const page = await this.db.$queryRaw<Array<{ order_id: bigint }>>(
        from
          ? Prisma.sql`SELECT s.order_id FROM order_money_snap s LEFT JOIN orders o ON o.id = s.order_id WHERE s.day >= ${localDay(from)} AND o.id IS NULL AND s.order_id > ${snapAfter} ORDER BY s.order_id LIMIT ${CHUNK}`
          : Prisma.sql`SELECT s.order_id FROM order_money_snap s LEFT JOIN orders o ON o.id = s.order_id WHERE o.id IS NULL AND s.order_id > ${snapAfter} ORDER BY s.order_id LIMIT ${CHUNK}`,
      );
      if (page.length === 0) break;
      const ids = page.map((r) => r.order_id);
      fixed += await this.syncChunk(ids);
      snapAfter = ids[ids.length - 1];
    }

    // Empty buckets are harmless to reads; sweep them so the table stays tight.
    await this.db.$executeRaw(
      Prisma.sql`DELETE FROM order_money_daily WHERE orders = 0 AND grand = 0 AND margin = 0 AND ret_fees = 0`,
    );
    if (days === null) await this.markReady();
    if (fixed > 0 || days === null) {
      if (fixed > 0) this.logger.warn(`order money reconcile corrected ${fixed} order(s)`);
      await this.cache.bumpVersion(ORDER_MONEY_NS);
    }
    return { scanned, fixed };
  }

  // ── read side ────────────────────────────────────────────────────────────

  /** One grouped read over the rollup — rows scanned = days × buckets, not orders. */
  async groups(scope: RollupScope): Promise<RollupGroup[]> {
    const where: Prisma.Sql[] = [];
    if (scope.fromDay) where.push(Prisma.sql`day >= ${scope.fromDay}`);
    if (scope.toDay) where.push(Prisma.sql`day < ${scope.toDay}`);
    if (scope.viewerId != null) {
      where.push(
        Prisma.sql`(merchant_id = ${scope.viewerId} OR agent_id = ${scope.viewerId})`,
      );
    }
    if (scope.merchantIn) {
      // An empty list is "nobody" — `IN ()` is a syntax error, so say it plainly.
      where.push(
        scope.merchantIn.length
          ? Prisma.sql`merchant_id IN (${Prisma.join(scope.merchantIn)})`
          : Prisma.sql`1 = 0`,
      );
    }
    if (scope.merchantNotIn?.length) {
      where.push(Prisma.sql`merchant_id NOT IN (${Prisma.join(scope.merchantNotIn)})`);
    }
    if (scope.merchantId != null) where.push(Prisma.sql`merchant_id = ${scope.merchantId}`);
    if (scope.merchantIds?.length) {
      where.push(Prisma.sql`merchant_id IN (${Prisma.join(scope.merchantIds)})`);
    }
    if (scope.unassigned) where.push(Prisma.sql`agent_id = 0`);
    else if (scope.agentId != null) where.push(Prisma.sql`agent_id = ${scope.agentId}`);
    if (scope.countryId != null) where.push(Prisma.sql`country_id = ${scope.countryId}`);
    if (scope.type) where.push(Prisma.sql`type = ${scope.type}`);

    const rows = await this.db.$queryRaw<
      Array<{
        status: string;
        currency_code: string;
        exchange_rate: Dec;
        orders: Dec | number | bigint;
        grand: Dec;
        margin: Dec;
        ret_fees: Dec;
      }>
    >(Prisma.sql`
      SELECT status, currency_code, exchange_rate,
             SUM(orders) AS orders, SUM(grand) AS grand,
             SUM(margin) AS margin, SUM(ret_fees) AS ret_fees
        FROM order_money_daily
       ${where.length ? Prisma.sql`WHERE ${Prisma.join(where, ' AND ')}` : Prisma.empty}
       GROUP BY status, currency_code, exchange_rate`);

    return rows
      .map((r) => ({
        status: r.status as RollupGroup['status'],
        currencyCode: r.currency_code,
        exchangeRate: r.exchange_rate,
        count: Number(r.orders),
        grand: r.grand,
        margin: r.margin,
        retFees: r.ret_fees,
      }))
      .filter((g) => g.count !== 0);
  }
}
