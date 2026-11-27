import { Injectable } from '@nestjs/common';
import { mergeOrderTypes } from '../orders/order-status';
import { createHash } from 'node:crypto';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { ReportFilterInput } from '../reports/reports.models';
import { parseWindowBound, type ReportWindow } from '../reports/reports.range';
import {
  CONFIRMATION_ELIGIBLE,
  DENOM_IN,
  SHIPPED_IN,
  scopeWhere,
  type ReportScope,
} from '../reports/reports.sql';
import { OPS_PERF_CACHE_NS, REPORTS_CACHE_NS } from '../orders/orders.cache';
import {
  OperationPerformancePayloadModel,
  OpOrderRowModel,
  OpOrdersPageInput,
  OpOrdersPageModel,
  OpOrdersScope,
  OpOrdersSort,
  OpSortDir,
} from './operation-performance.models';

/** The mariadb driver hands COUNT/SUM back as BigInt; GraphQL Int rejects it. */
const num = (v: unknown): number => Number(v ?? 0) || 0;
/** AVG over zero rows is NULL — kept as null so the page shows a dash, not "0s". */
const avg = (v: unknown): number | null =>
  v == null ? null : Math.max(0, Number(v));
const rate = (a: number, b: number): number => (b > 0 ? a / b : 0);

// ── Shared SQL expressions (orders aliased `o`) ─────────────────────────────

/** Seconds between two columns, floored at 0 (a clock that ran backwards is noise, not time). */
const secs = (a: string, b: string): string =>
  `GREATEST(0, TIMESTAMPDIFF(SECOND, ${a}, ${b}))`;

/**
 * The call-center verdict moment for a non-logistic order: confirmed_at if it
 * was ever confirmed (a later WFD→cancel does not reopen the call-center side),
 * otherwise cancelled_at when it died before confirmation.
 */
const CC_END = `COALESCE(o.confirmed_at, CASE WHEN o.status = 'cancelled' THEN o.cancelled_at END)`;

/**
 * The logistics verdict moment. A refund (delivered → returned) carries BOTH
 * delivered_at and returned_at and counts as a RETURN — returned_at wins.
 */
const LOG_END = `CASE WHEN o.status = 'returned' THEN o.returned_at WHEN o.status = 'delivered' THEN o.delivered_at END`;

/** Done for its type: call_center ends at the call-center verdict, every shipping type at the courier's. */
const FINISHED = `(
  (o.type = 'call_center' AND o.status IN ('confirmed','cancelled','duplicated'))
  OR (o.type <> 'call_center' AND o.status IN ('delivered','returned','cancelled','duplicated'))
)`;

/** Completed (the success half of finished) — the Orders card's green widget. */
const COMPLETED = `(
  (o.type = 'call_center' AND o.status = 'confirmed')
  OR (o.type <> 'call_center' AND o.status IN ('delivered','returned'))
)`;

/** When the order reached its end; NULL while open. */
const ENDED_AT = `CASE
  WHEN NOT ${FINISHED} THEN NULL
  WHEN o.status IN ('cancelled','duplicated') THEN COALESCE(o.cancelled_at, o.closed_at, o.updated_at)
  WHEN o.type = 'call_center' THEN o.confirmed_at
  ELSE ${LOG_END}
END`;

/**
 * Sort whitelist. Durations sort on the same expressions the table renders.
 * For an OPEN order "handling so far" grows as created_at gets older, so it
 * sorts on created_at reversed — no NOW() in an ORDER BY of a cached read.
 */
function sortExpr(sort: OpOrdersSort, scope: OpOrdersScope): string {
  switch (sort) {
    case OpOrdersSort.ID:
      return 'o.id';
    case OpOrdersSort.CREATED:
      return 'o.created_at';
    case OpOrdersSort.UPDATED:
      return 'o.updated_at';
    case OpOrdersSort.STATUS:
      return 'CAST(o.status AS CHAR)';
    case OpOrdersSort.HANDLING:
      return scope === OpOrdersScope.OPEN
        ? '-UNIX_TIMESTAMP(o.created_at)'
        : secs('o.created_at', ENDED_AT);
    case OpOrdersSort.CONFIRMATION:
      return secs('o.created_at', 'o.confirmed_at');
    case OpOrdersSort.DELIVERY:
      return secs('o.dip_at', 'o.delivered_at');
    case OpOrdersSort.PAYMENT:
      return secs('o.delivered_at', 'o.paid_at');
  }
}

interface CardsRow {
  total: unknown;
  pending: unknown;
  cancelled: unknown;
  completed: unknown;
  cc_proc_avg: unknown;
  cc_proc_n: unknown;
  cc_handle_avg: unknown;
  cc_handle_n: unknown;
  cc_conf_avg: unknown;
  cc_conf_n: unknown;
  cc_canc_avg: unknown;
  cc_canc_n: unknown;
  confirm_denom: unknown;
  confirmed_rate_n: unknown;
  log_proc_avg: unknown;
  log_proc_n: unknown;
  log_handle_avg: unknown;
  log_handle_n: unknown;
  log_dlv_avg: unknown;
  log_dlv_n: unknown;
  log_ret_avg: unknown;
  log_ret_n: unknown;
  log_pay_avg: unknown;
  log_pay_n: unknown;
  ship_denom: unknown;
  delivered: unknown;
  returned: unknown;
}

interface OrderRow {
  id: bigint;
  type: string;
  status: string;
  payment: string;
  created_at: Date;
  updated_at: Date;
  handled_at: Date | null;
  ended_at: Date | null;
  confirmed_at: Date | null;
  cancelled_at: Date | null;
  wfd_at: Date | null;
  dip_at: Date | null;
  delivered_at: Date | null;
  returned_at: Date | null;
  paid_at: Date | null;
}

/**
 * Operation Performance — durations per leg, over the 095 stage clocks.
 *
 * ---------------------------------------------------------------------------
 * CACHE POLICY (doctrine 5.1)
 * ---------------------------------------------------------------------------
 *   opp:v{O}:r{R}:{sig}           the three cards for one filter signature.
 *   oppt:v{O}:r{R}:{sig}:{page}   one page of one table (scope/page/size/sort).
 *     TTL 6h — combinatorial tier (unbounded keyspace, one key per filter
 *     combination). Freshness is the version pair:
 *       R = ver:reports  bumped by every order write that moves a status or a
 *                        milestone (create, transition, paid, refund, reset,
 *                        archive) — exactly what these numbers are made of.
 *       O = ver:opperf   bumped by EVERY order invalidate, including the two
 *                        writes `reports` deliberately ignores: a dispatch-
 *                        stage advance (starts the logistics handling clock)
 *                        and an operator assignment (moves updated_at, which
 *                        orders the open table). Bumping `reports` for those
 *                        would throw away every money report for nothing.
 *   No clock-derived value is cached: rows carry timestamps; "so far" for an
 *   open order is computed by the client against `serverNow`.
 *
 * Scale: every query is bounded by `scopeWhere` (idx_orders_report range on
 * the chosen date column). The cards are one conditional-aggregate pass; a
 * table page is one COUNT + one LIMIT 25 over the same range.
 */
@Injectable()
export class OperationPerformanceService {
  private static readonly TTL = 6 * 60 * 60;
  /** DB-vs-process clock offset, re-measured at most every 10 minutes. */
  private skew: { ms: number; at: number } | null = null;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  private toScope(input: ReportFilterInput): ReportScope {
    const window: ReportWindow = {
      from: parseWindowBound(input.from, false),
      to: parseWindowBound(input.to, true),
    };
    if (!(window.from < window.to)) {
      window.to = new Date(window.from.getTime() + 86_400_000);
    }
    return {
      window,
      dateField: input.dateField,
      countryIds:
        input.countryIds && input.countryIds.length > 0
          ? [...input.countryIds].sort((a, b) => a - b)
          : undefined,
      merchantId: input.merchantId ? BigInt(input.merchantId) : undefined,
      agencyScope: input.agencyScope,
      agentId: input.agentId ? BigInt(input.agentId) : undefined,
      productId: input.productId ? BigInt(input.productId) : undefined,
      orderIds:
        input.orderIds && input.orderIds.length > 0
          ? [...new Set(input.orderIds)].map((i) => BigInt(i)).sort((a, b) => (a < b ? -1 : 1))
          : undefined,
      orderTypes: mergeOrderTypes(input.type, input.types),
    };
  }

  private signature(scope: ReportScope): string {
    return createHash('sha1')
      .update(
        JSON.stringify({
          f: scope.window.from.getTime(),
          t: scope.window.to.getTime(),
          df: scope.dateField,
          cc: scope.countryIds ?? null,
          m: scope.merchantId?.toString() ?? null,
          ag: scope.agencyScope?.token ?? null,
          p: scope.productId?.toString() ?? null,
          a: scope.agentId?.toString() ?? null,
          ot: scope.orderTypes ?? null,
          // Large lists hash to one fixed-size token, never into the key itself.
          o: scope.orderIds
            ? createHash('sha1').update(scope.orderIds.join(',')).digest('hex')
            : null,
        }),
      )
      .digest('hex');
  }

  private async versions(): Promise<string> {
    const [r, o] = await Promise.all([
      this.cache.version(REPORTS_CACHE_NS),
      this.cache.version(OPS_PERF_CACHE_NS),
    ]);
    // opperf FIRST: the flush registry's orphan sweep reads `{prefix}:v{N}:`.
    return `${o}:r${r}`;
  }

  // ── Cards ─────────────────────────────────────────────────────────────────

  async cards(input: ReportFilterInput): Promise<OperationPerformancePayloadModel> {
    const scope = this.toScope(input);
    const ver = await this.versions();
    return this.cache.getOrLoad(
      `opp:v${ver}:${this.signature(scope)}`,
      OperationPerformanceService.TTL,
      () => this.buildCards(scope),
    );
  }

  private async buildCards(scope: ReportScope): Promise<OperationPerformancePayloadModel> {
    const R = Prisma.raw;
    const [row] = await this.db.$queryRaw<CardsRow[]>`
      SELECT
        COUNT(*) AS total,
        SUM(o.status = 'pending') AS pending,
        SUM(o.status IN ('cancelled','duplicated')) AS cancelled,
        SUM(${R(COMPLETED)}) AS completed,

        AVG(CASE WHEN o.type <> 'logistic' AND ${R(CC_END)} IS NOT NULL
                 THEN ${R(secs('o.created_at', CC_END))} END) AS cc_proc_avg,
        SUM(o.type <> 'logistic' AND ${R(CC_END)} IS NOT NULL) AS cc_proc_n,
        AVG(CASE WHEN o.type <> 'logistic' AND ${R(CC_END)} IS NOT NULL
                 THEN ${R(secs('o.created_at', CC_END))} END) AS cc_handle_avg,
        SUM(o.type <> 'logistic' AND ${R(CC_END)} IS NOT NULL) AS cc_handle_n,
        AVG(CASE WHEN o.type <> 'logistic' AND o.confirmed_at IS NOT NULL
                 THEN ${R(secs('o.created_at', 'o.confirmed_at'))} END) AS cc_conf_avg,
        SUM(o.type <> 'logistic' AND o.confirmed_at IS NOT NULL) AS cc_conf_n,
        AVG(CASE WHEN o.type <> 'logistic' AND o.confirmed_at IS NULL
                      AND o.status = 'cancelled' AND o.cancelled_at IS NOT NULL
                 THEN ${R(secs('o.created_at', 'o.cancelled_at'))} END) AS cc_canc_avg,
        SUM(o.type <> 'logistic' AND o.confirmed_at IS NULL AND o.status = 'cancelled') AS cc_canc_n,
        SUM(${CONFIRMATION_ELIGIBLE}) AS confirm_denom,
        SUM(${DENOM_IN}) AS confirmed_rate_n,

        AVG(CASE WHEN o.type <> 'call_center' AND o.wfd_at IS NOT NULL AND ${R(LOG_END)} IS NOT NULL
                 THEN ${R(secs('o.wfd_at', LOG_END))} END) AS log_proc_avg,
        SUM(o.type <> 'call_center' AND o.wfd_at IS NOT NULL AND ${R(LOG_END)} IS NOT NULL) AS log_proc_n,
        AVG(CASE WHEN o.type <> 'call_center' AND o.ship_handled_at IS NOT NULL AND ${R(LOG_END)} IS NOT NULL
                 THEN ${R(secs('o.ship_handled_at', LOG_END))} END) AS log_handle_avg,
        SUM(o.type <> 'call_center' AND o.ship_handled_at IS NOT NULL AND ${R(LOG_END)} IS NOT NULL) AS log_handle_n,
        AVG(CASE WHEN o.status = 'delivered' AND o.dip_at IS NOT NULL
                 THEN ${R(secs('o.dip_at', 'o.delivered_at'))} END) AS log_dlv_avg,
        SUM(o.status = 'delivered' AND o.dip_at IS NOT NULL) AS log_dlv_n,
        AVG(CASE WHEN o.status = 'returned' AND o.dip_at IS NOT NULL AND o.returned_at IS NOT NULL
                 THEN ${R(secs('o.dip_at', 'o.returned_at'))} END) AS log_ret_avg,
        SUM(o.status = 'returned' AND o.dip_at IS NOT NULL AND o.returned_at IS NOT NULL) AS log_ret_n,
        AVG(CASE WHEN o.status = 'delivered' AND o.payment = 'paid' AND o.paid_at IS NOT NULL
                 THEN ${R(secs('o.delivered_at', 'o.paid_at'))} END) AS log_pay_avg,
        SUM(o.status = 'delivered' AND o.payment = 'paid' AND o.paid_at IS NOT NULL) AS log_pay_n,
        SUM(${SHIPPED_IN}) AS ship_denom,
        SUM(o.status = 'delivered') AS delivered,
        SUM(o.status = 'returned') AS returned
      FROM orders o
      WHERE ${scopeWhere(scope)}`;

    const total = num(row?.total);
    const pending = num(row?.pending);
    const cancelled = num(row?.cancelled);
    const completed = num(row?.completed);
    const confirmDenom = num(row?.confirm_denom);
    const shipDenom = num(row?.ship_denom);
    const cancelledCount = num(row?.cc_canc_n);

    return {
      orders: {
        total,
        pending,
        cancelled,
        completed,
        active: Math.max(0, total - pending - cancelled - completed),
      },
      callCenter: {
        processingAvg: avg(row?.cc_proc_avg),
        processingCount: num(row?.cc_proc_n),
        handlingAvg: avg(row?.cc_handle_avg),
        handlingCount: num(row?.cc_handle_n),
        confirmationAvg: avg(row?.cc_conf_avg),
        confirmedCount: num(row?.cc_conf_n),
        cancellationAvg: avg(row?.cc_canc_avg),
        cancelledCount,
        confirmDenom,
        confirmationRate: rate(num(row?.confirmed_rate_n), confirmDenom),
        cancellationRate: rate(cancelledCount, confirmDenom),
      },
      logistic: {
        processingAvg: avg(row?.log_proc_avg),
        processingCount: num(row?.log_proc_n),
        handlingAvg: avg(row?.log_handle_avg),
        handlingCount: num(row?.log_handle_n),
        deliveryAvg: avg(row?.log_dlv_avg),
        deliveredCount: num(row?.log_dlv_n),
        returnAvg: avg(row?.log_ret_avg),
        returnedCount: num(row?.log_ret_n),
        paymentAvg: avg(row?.log_pay_avg),
        paidCount: num(row?.log_pay_n),
        shipDenom,
        deliveryRate: rate(num(row?.delivered), shipDenom),
        returnRate: rate(num(row?.returned), shipDenom),
      },
    };
  }

  // ── Tables ────────────────────────────────────────────────────────────────

  async ordersPage(
    input: ReportFilterInput,
    pageInput: OpOrdersPageInput,
  ): Promise<OpOrdersPageModel> {
    const scope = this.toScope(input);
    const page = pageInput.page;
    const pageSize = pageInput.pageSize;
    const sort =
      pageInput.sort ??
      (pageInput.scope === OpOrdersScope.OPEN ? OpOrdersSort.UPDATED : OpOrdersSort.CREATED);
    const dir = pageInput.dir ?? OpSortDir.DESC;
    const ver = await this.versions();
    const key = `oppt:v${ver}:${this.signature(scope)}:${pageInput.scope}:${page}:${pageSize}:${sort}:${dir}`;

    const [doc, serverNow] = await Promise.all([
      this.cache.getOrLoad(key, OperationPerformanceService.TTL, () =>
        this.loadPage(scope, pageInput.scope, page, pageSize, sort, dir),
      ),
      this.dbNow(),
    ]);
    return { ...doc, page, pageSize, serverNow };
  }

  private async loadPage(
    scope: ReportScope,
    which: OpOrdersScope,
    page: number,
    pageSize: number,
    sort: OpOrdersSort,
    dir: OpSortDir,
  ): Promise<{ rows: OpOrderRowModel[]; total: number }> {
    const R = Prisma.raw;
    const where = Prisma.sql`${scopeWhere(scope)} AND ${R(
      which === OpOrdersScope.FINISHED ? FINISHED : `NOT ${FINISHED}`,
    )}`;
    // NULL durations sink to the bottom in BOTH directions — "unknown" is never
    // the slowest or the fastest order.
    const expr = sortExpr(sort, which);
    const order = R(
      `(${expr}) IS NULL, ${expr} ${dir === OpSortDir.ASC ? 'ASC' : 'DESC'}, o.id DESC`,
    );
    const offset = (page - 1) * pageSize;

    const [countRows, rows] = await Promise.all([
      this.db.$queryRaw<Array<{ c: unknown }>>`
        SELECT COUNT(*) AS c FROM orders o WHERE ${where}`,
      this.db.$queryRaw<OrderRow[]>`
        SELECT o.id, o.type, o.status, o.payment, o.created_at, o.updated_at,
               o.handled_at, ${R(ENDED_AT)} AS ended_at,
               o.confirmed_at, o.cancelled_at, o.wfd_at, o.dip_at,
               o.delivered_at, o.returned_at, o.paid_at
          FROM orders o
         WHERE ${where}
         ORDER BY ${order}
         LIMIT ${pageSize} OFFSET ${offset}`,
    ]);

    return {
      total: num(countRows[0]?.c),
      rows: rows.map((r) => ({
        id: r.id.toString(),
        type: String(r.type),
        status: String(r.status),
        payment: String(r.payment),
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        handledAt: r.handled_at,
        endedAt: r.ended_at,
        confirmedAt: r.confirmed_at,
        cancelledAt: r.cancelled_at,
        wfdAt: r.wfd_at,
        dipAt: r.dip_at,
        deliveredAt: r.delivered_at,
        returnedAt: r.returned_at,
        paidAt: r.paid_at,
      })),
    };
  }

  /**
   * "Now" on the same clock the stored timestamps were written on, without a
   * query per request: the DB-vs-process offset is measured once and reused for
   * 10 minutes. On a host where they agree the offset is ~0.
   */
  private async dbNow(): Promise<Date> {
    const fresh = this.skew && Date.now() - this.skew.at < 10 * 60_000;
    if (!fresh) {
      const [r] = await this.db.$queryRaw<Array<{ n: Date }>>`SELECT NOW() AS n`;
      this.skew = { ms: r ? new Date(r.n).getTime() - Date.now() : 0, at: Date.now() };
    }
    return new Date(Date.now() + (this.skew?.ms ?? 0));
  }
}
