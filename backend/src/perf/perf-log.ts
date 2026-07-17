import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdir, appendFile, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import { runtimeFlags } from '../common/runtime-flags';

/**
 * Performance log pipeline — records every GraphQL operation (with the SQL it
 * ran and per-query timings) and every client page load into hourly JSONL
 * files: logs/perf/YYYY-MM-DD/HH.jsonl (local time).
 *
 * Design constraints (doctrine §5/§6):
 * - Hot path cost when perf_log_mode is OFF: one boolean check. Nothing else.
 * - Hot path cost when ON: an in-memory array push; disk writes are buffered
 *   and flushed on a timer, never awaited by a request.
 * - SECURITY: SQL is stored with `?` placeholders only. Bound parameter
 *   values (passwords, tokens, customer data) are NEVER written to disk.
 * - Module-level singleton (not DI) because Apollo plugins and the Prisma
 *   query hook are wired at bootstrap, outside Nest's injector — same
 *   precedent as common/runtime-flags.ts.
 * - Reading is a cold admin-only path: whole-file line scans are fine; the
 *   scan is bounded by the hourly rotation (worst case a few MB per file).
 */

// ---------------------------------------------------------------------------
// Entry shapes (one JSON object per JSONL line)
// ---------------------------------------------------------------------------

export interface PerfQueryRecord {
  /** SQL with `?` placeholders — parameter values are never stored. */
  sql: string;
  ms: number;
}

export interface PerfOperationEntry {
  t: string; // ISO timestamp
  type: 'operation';
  /** Correlation id of the page view this operation belongs to (x-cs-nav). */
  navId?: string;
  /** Route the user was on when the operation fired (x-cs-page). */
  page?: string;
  op: string;
  serverMs: number;
  /** Total time spent in SQL across all queries. */
  queryMs: number;
  queries: PerfQueryRecord[];
  errorCode?: string;
  traceId?: string;
  userId?: string;
}

export interface PerfPageViewEntry {
  t: string;
  type: 'pageview';
  navId: string;
  page: string;
  navType: 'full' | 'spa';
  /** Full load: navigationStart→load. SPA: navigation begin→commit. */
  durationMs: number;
  ttfbMs?: number;
  fcpMs?: number;
  lcpMs?: number;
  domReadyMs?: number;
  userId?: string;
}

export type PerfEntry = PerfOperationEntry | PerfPageViewEntry;

// ---------------------------------------------------------------------------
// Per-request context (AsyncLocalStorage)
// ---------------------------------------------------------------------------

interface PerfRequestStore {
  queries: PerfQueryRecord[];
}

const als = new AsyncLocalStorage<PerfRequestStore>();

export const perfContext = {
  /** Enter a fresh per-request store; used by the /graphql middleware. */
  run(fn: () => void): void {
    als.run({ queries: [] }, fn);
  },

  /** Called by the Prisma query hook. No-op outside a request context. */
  recordQuery(sql: string, ms: number): void {
    const store = als.getStore();
    if (!store) return;
    store.queries.push({ sql, ms });
  },

  /** Drain the queries collected for the current request. */
  takeQueries(): PerfQueryRecord[] {
    const store = als.getStore();
    if (!store) return [];
    const queries = store.queries;
    store.queries = [];
    return queries;
  },
};

// ---------------------------------------------------------------------------
// Buffered JSONL writer with hourly rotation + retention
// ---------------------------------------------------------------------------

const logger = new Logger('PerfLog');

const ROOT = process.env.PERF_LOG_DIR ?? join(process.cwd(), 'logs', 'perf');
const RETENTION_DAYS = Number(process.env.PERF_LOG_RETENTION_DAYS ?? 14);
const FLUSH_INTERVAL_MS = 2_000;
const FLUSH_THRESHOLD = 500; // flush early if a burst fills the buffer

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const HOUR_RE = /^\d{2}\.jsonl$/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}
function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

let buffer: Array<{ day: string; hour: string; line: string }> = [];
let flushTimer: NodeJS.Timeout | null = null;
let flushing = false;
let lastCleanupDay = '';

async function flush(): Promise<void> {
  if (flushing || buffer.length === 0) return;
  flushing = true;
  const batch = buffer;
  buffer = [];
  try {
    // Group the batch by target file (usually a single group).
    const groups = new Map<string, string[]>();
    for (const item of batch) {
      const key = `${item.day}/${item.hour}`;
      const arr = groups.get(key);
      if (arr) arr.push(item.line);
      else groups.set(key, [item.line]);
    }
    for (const [key, lines] of groups) {
      const [day, hour] = key.split('/');
      const dir = join(ROOT, day);
      await mkdir(dir, { recursive: true });
      await appendFile(
        join(dir, `${hour}.jsonl`),
        lines.join('\n') + '\n',
        'utf8',
      );
    }
  } catch (e) {
    logger.warn(`Perf log flush failed: ${(e as Error).message}`);
  } finally {
    flushing = false;
  }
}

/** Delete day folders older than the retention window. Runs once per day. */
async function cleanupOldDays(today: string): Promise<void> {
  if (lastCleanupDay === today) return;
  lastCleanupDay = today;
  try {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - RETENTION_DAYS);
    const cutoffKey = dayKey(cutoff);
    const entries = await readdir(ROOT, { withFileTypes: true });
    for (const e of entries) {
      if (e.isDirectory() && DAY_RE.test(e.name) && e.name < cutoffKey) {
        await rm(join(ROOT, e.name), { recursive: true, force: true });
        logger.log(`Perf log retention: deleted ${e.name}`);
      }
    }
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
      logger.warn(`Perf log cleanup failed: ${(e as Error).message}`);
    }
  }
}

export const perfLog = {
  /** Queue an entry for persistence. Cheap: one push; never touches disk. */
  write(entry: PerfEntry): void {
    if (!runtimeFlags.perfLogMode) return;
    const now = new Date();
    const day = dayKey(now);
    buffer.push({
      day,
      hour: pad2(now.getHours()),
      line: JSON.stringify(entry),
    });
    void cleanupOldDays(day);
    if (buffer.length >= FLUSH_THRESHOLD) {
      void flush();
    } else if (!flushTimer) {
      flushTimer = setInterval(() => {
        void flush();
        if (buffer.length === 0 && flushTimer && !flushing) {
          clearInterval(flushTimer);
          flushTimer = null;
        }
      }, FLUSH_INTERVAL_MS);
      flushTimer.unref();
    }
  },

  /** Force pending entries to disk (shutdown hook / tests). */
  async flushNow(): Promise<void> {
    await flush();
  },

  /**
   * Wipe ALL perf logs (admin "clear before a fresh test run"). Drops the
   * in-memory buffer first so a pending flush can't resurrect a file we're
   * about to delete, then removes every day folder. Returns folders deleted.
   * Cold, deliberate, permission-gated path — a full rmdir is fine here.
   */
  async purgeAll(): Promise<number> {
    buffer = [];
    lastCleanupDay = '';
    let deleted = 0;
    try {
      const entries = await readdir(ROOT, { withFileTypes: true });
      for (const e of entries) {
        if (e.isDirectory() && DAY_RE.test(e.name)) {
          await rm(join(ROOT, e.name), { recursive: true, force: true });
          deleted++;
        }
      }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
    logger.log(`Perf logs purged: ${deleted} day folder(s) deleted`);
    return deleted;
  },

  // ------------------------------------------------------------------ read
  // Cold path: admin-only browsing. Bounded by hourly file rotation.

  async listDays(): Promise<string[]> {
    try {
      const entries = await readdir(ROOT, { withFileTypes: true });
      return entries
        .filter((e) => e.isDirectory() && DAY_RE.test(e.name))
        .map((e) => e.name)
        .sort()
        .reverse();
    } catch {
      return []; // no logs yet
    }
  },

  async listHours(day: string): Promise<string[]> {
    if (!DAY_RE.test(day)) return [];
    try {
      const files = await readdir(join(ROOT, day));
      return files
        .filter((f) => HOUR_RE.test(f))
        .map((f) => f.slice(0, 2))
        .sort()
        .reverse();
    } catch {
      return [];
    }
  },

  async readEntries(options: {
    day: string;
    hour?: string;
    type?: 'operation' | 'pageview';
    /** Substring match on the route (page field). */
    route?: string;
    /** Exact navigation id — drill into one page view. */
    navId?: string;
    /** Only entries slower than this (serverMs / durationMs). */
    minMs?: number;
    offset: number;
    limit: number;
  }): Promise<{ entries: PerfEntry[]; total: number }> {
    const { day, hour, type, route, navId, minMs, offset, limit } = options;
    if (!DAY_RE.test(day)) return { entries: [], total: 0 };

    const hours =
      hour !== undefined ? [pad2(Number(hour))] : await this.listHours(day);
    const all: PerfEntry[] = [];
    for (const h of hours) {
      let content: string;
      try {
        content = await readFile(join(ROOT, day, `${h}.jsonl`), 'utf8');
      } catch {
        continue;
      }
      for (const line of content.split('\n')) {
        if (!line) continue;
        try {
          all.push(JSON.parse(line) as PerfEntry);
        } catch {
          /* skip torn line (e.g. crash mid-write) */
        }
      }
    }

    let filtered = all;
    if (type) filtered = filtered.filter((e) => e.type === type);
    if (route) {
      const needle = route.toLowerCase();
      filtered = filtered.filter((e) =>
        (e.page ?? '').toLowerCase().includes(needle),
      );
    }
    if (navId) filtered = filtered.filter((e) => e.navId === navId);
    if (minMs !== undefined) {
      filtered = filtered.filter((e) =>
        e.type === 'operation' ? e.serverMs >= minMs : e.durationMs >= minMs,
      );
    }

    // Newest first (files are append-ordered oldest→newest).
    filtered.reverse();
    return {
      entries: filtered.slice(offset, offset + limit),
      total: filtered.length,
    };
  },
};
