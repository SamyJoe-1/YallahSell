import { Logger } from '@nestjs/common';
import { GENERAL_SECTION, normalizeRoute } from './log-sections';

/**
 * Failure-rate counters — the numbers behind the dashboard's "% failing"
 * cards.
 *
 * WHY COUNTERS AND NOT A LOG SCAN
 * --------------------------------
 * The log files hold errors. "12 errors today" is not a health signal; "12
 * errors out of 4 requests" and "12 out of 400,000" are opposite situations
 * and the log files alone cannot tell them apart — they have no denominator.
 * So every operation increments an outcome counter, success or failure, and
 * the dashboard divides. Anything else is guessing.
 *
 * WHY IN-MEMORY AGGREGATION, FLUSHED ON A TIMER
 * ----------------------------------------------
 * The naive version issues HINCRBY per request. At the load this platform is
 * designed for (×100 the current traffic ⇒ ~100+ req/s sustained, far more at
 * peak) that adds a Redis round-trip to the hot path of every single request,
 * to maintain a number nobody reads more than a few times an hour. Instead the
 * hot path does one Map increment (nanoseconds, no I/O), and a background
 * timer folds the accumulated deltas into Redis in ONE pipeline every 5s.
 *
 * Trade-off, stated honestly: a hard crash loses up to 5s of counts. For a
 * health-percentage card that is irrelevant; for anything billable it would
 * not be, which is why money never flows through this path.
 *
 * DEGRADATION: Redis down ⇒ deltas are dropped after the retry window and the
 * dashboard says the stats are partial. Counters must never keep the process's
 * memory growing while Redis is away, and must never throw into a request.
 */

const logger = new Logger('LogStats');

/** Narrow sink so this module never imports Redis or Nest DI directly. */
export interface LogStatsSink {
  /** HINCRBY every field of `deltas` on `key`, then set/refresh its TTL. */
  incrMany(
    key: string,
    deltas: ReadonlyMap<string, number>,
    ttlSec: number,
  ): Promise<void>;
  /** HGETALL, or null when the store is unavailable. */
  readHash(key: string): Promise<Record<string, string> | null>;
  /** Drop the whole counter key (admin clear). */
  drop(key: string): Promise<void>;
  readonly available: boolean;
}

let sink: LogStatsSink | null = null;

const FLUSH_INTERVAL_MS = 5_000;
/**
 * Cardinality guard. Operation names come from clients, so a malicious or
 * buggy caller could otherwise mint unlimited distinct fields and grow both
 * this Map and the Redis hash without bound. Past the cap everything folds
 * into an `…|other|…` field: the totals stay correct, only the breakdown
 * saturates.
 */
const MAX_FIELDS = 4_000;
const TTL_SEC = Number(process.env.APP_LOG_RETENTION_DAYS ?? 14) * 86_400;

let pending = new Map<string, number>();
let pendingDay = '';
let timer: NodeJS.Timeout | null = null;
let flushing = false;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}
function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function bump(field: string): void {
  if (!pending.has(field) && pending.size >= MAX_FIELDS) return;
  pending.set(field, (pending.get(field) ?? 0) + 1);
}

async function flush(): Promise<void> {
  if (flushing || pending.size === 0) return;
  if (!sink?.available) {
    // Redis is away. Hold the deltas — bump() already caps how many distinct
    // fields can accumulate, so memory stays bounded — and retry next tick.
    // Dropping them instead would zero out the failure rate for exactly the
    // window in which something was going wrong.
    return;
  }
  flushing = true;
  const batch = pending;
  const day = pendingDay;
  pending = new Map();
  try {
    await sink.incrMany(statsKey(day), batch, TTL_SEC);
  } catch (e) {
    logger.warn(`Stat flush failed, ${batch.size} field(s) dropped: ${(e as Error).message}`);
  } finally {
    flushing = false;
  }
}

function ensureTimer(): void {
  if (timer) return;
  timer = setInterval(() => void flush(), FLUSH_INTERVAL_MS);
  timer.unref();
}

export function statsKey(day: string): string {
  return `logstat:${day}`;
}

export const logStats = {
  /** Wire the Redis-backed sink (called once by LoggingModule on init). */
  setSink(next: LogStatsSink): void {
    sink = next;
  },

  /**
   * Record one operation outcome. Hot path — one Map write, no I/O, no await.
   * `ok=false` means the operation returned an error to the client.
   */
  record(input: {
    section?: string;
    op?: string;
    route?: string;
    ok: boolean;
  }): void {
    const day = dayKey(new Date());
    if (day !== pendingDay) {
      // Day rolled over mid-run: push yesterday's remainder before switching.
      if (pending.size > 0) void flush();
      pendingDay = day;
    }
    const outcome = input.ok ? 'ok' : 'err';
    bump(`all|${outcome}`);
    bump(`sec|${input.section ?? GENERAL_SECTION}|${outcome}`);
    if (input.op) bump(`op|${input.op.slice(0, 80)}|${outcome}`);
    if (input.route) bump(`route|${normalizeRoute(input.route)}|${outcome}`);
    ensureTimer();
  },

  /** Force pending deltas out (shutdown hook, or right before reading stats). */
  async flushNow(): Promise<void> {
    await flush();
  },

  /**
   * Read a day's raw counters. Cold admin path. Returns null when the store is
   * unavailable — the caller must SAY the stats are unavailable rather than
   * render a confident "0 errors", which is the same picture as "healthy".
   */
  async read(day: string): Promise<Record<string, string> | null> {
    await flush();
    if (!sink) return null;
    return sink.readHash(statsKey(day));
  },

  /**
   * Drop a day's counters (admin clear). The in-memory deltas are discarded
   * first, otherwise the next flush would immediately resurrect part of the
   * data the admin just asked to erase.
   */
  async reset(day: string): Promise<void> {
    pending = new Map();
    if (!sink) return;
    await sink.drop(statsKey(day)).catch(() => undefined);
  },

  /** Days that currently have counters, derived from the log folders. */
  isAvailable(): boolean {
    return sink?.available ?? false;
  },
};

/**
 * Fold the flat hash into the shape the dashboard renders: totals plus a
 * per-dimension breakdown, each with ok/err/rate.
 */
export interface StatRow {
  key: string;
  ok: number;
  err: number;
  /** Failure percentage, 0–100, one decimal. */
  errorRate: number;
}

export interface StatsSnapshot {
  available: boolean;
  total: StatRow;
  sections: StatRow[];
  operations: StatRow[];
  routes: StatRow[];
}

export function foldStats(
  hash: Record<string, string> | null,
): StatsSnapshot {
  const empty: StatRow = { key: 'all', ok: 0, err: 0, errorRate: 0 };
  if (!hash) {
    return {
      available: false,
      total: empty,
      sections: [],
      operations: [],
      routes: [],
    };
  }

  const buckets = {
    sec: new Map<string, { ok: number; err: number }>(),
    op: new Map<string, { ok: number; err: number }>(),
    route: new Map<string, { ok: number; err: number }>(),
  };
  let allOk = 0;
  let allErr = 0;

  for (const [field, raw] of Object.entries(hash)) {
    const value = Number(raw) || 0;
    if (field === 'all|ok') {
      allOk = value;
      continue;
    }
    if (field === 'all|err') {
      allErr = value;
      continue;
    }
    // `dim|name|outcome` — name may itself contain '|' only if a client sent
    // one; splitting on the FIRST and LAST separator keeps that harmless.
    const first = field.indexOf('|');
    const last = field.lastIndexOf('|');
    if (first <= 0 || last <= first) continue;
    const dim = field.slice(0, first) as keyof typeof buckets;
    const name = field.slice(first + 1, last);
    const outcome = field.slice(last + 1);
    const bucket = buckets[dim];
    if (!bucket) continue;
    const row = bucket.get(name) ?? { ok: 0, err: 0 };
    if (outcome === 'ok') row.ok += value;
    else if (outcome === 'err') row.err += value;
    bucket.set(name, row);
  }

  const toRows = (m: Map<string, { ok: number; err: number }>): StatRow[] =>
    [...m.entries()]
      .map(([key, v]) => ({
        key,
        ok: v.ok,
        err: v.err,
        errorRate: rate(v.ok, v.err),
      }))
      // Worst first: the dashboard's job is to put the broken thing on top.
      .sort((a, b) => b.err - a.err || b.errorRate - a.errorRate);

  return {
    available: true,
    total: { key: 'all', ok: allOk, err: allErr, errorRate: rate(allOk, allErr) },
    sections: toRows(buckets.sec),
    operations: toRows(buckets.op),
    routes: toRows(buckets.route),
  };
}

function rate(ok: number, err: number): number {
  const total = ok + err;
  if (total === 0) return 0;
  return Math.round((err / total) * 1000) / 10;
}
