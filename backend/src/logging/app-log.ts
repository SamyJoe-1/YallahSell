import { mkdir, appendFile, readdir, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import {
  GENERAL_SECTION,
  LOG_SECTION_IDS,
  isKnownSection,
} from './log-sections';

/**
 * The application log pipeline — classified, on disk, queryable.
 *
 * LAYOUT: logs/app/<section>/<YYYY-MM-DD>/<HH>.jsonl   (local time)
 *
 * One folder per domain (products, integrations, auth, …) so an incident in
 * one area is read without wading through unrelated traffic, plus a mandatory
 * `general` bucket that catches everything unattributed. Hourly rotation keeps
 * any single file small enough to scan on the cold admin path.
 *
 * DESIGN CONSTRAINTS (doctrine §5/§6/§7)
 * - Writing NEVER awaits disk on the request path: entries land in an in-memory
 *   buffer and a timer flushes them. An error storm therefore costs one array
 *   push per error, not one fsync per error — logging must not be the thing
 *   that takes the process down when things are already going wrong.
 * - Writing NEVER throws into a caller. A failed flush is logged and dropped.
 *   A logger that can crash the request it is describing is a liability.
 * - Developer detail (message, stack, context) lives HERE and only here. The
 *   client envelope stays `{ code, message, traceId }` (§7).
 * - Secrets are redacted before serialization — passwords, tokens, OTP codes
 *   and card data must never reach disk, even in a crash context blob.
 * - Reading is admin-only and cold: whole-file line scans are fine, bounded by
 *   the hourly rotation.
 *
 * Module-level singleton (not DI): the GraphQL error formatter and Apollo
 * plugins are wired at bootstrap, outside Nest's injector — same precedent as
 * common/runtime-flags.ts and perf/perf-log.ts.
 */

export type LogLevel = 'error' | 'warn' | 'info';
export const LOG_LEVELS: readonly LogLevel[] = ['error', 'warn', 'info'];

export interface AppLogEntry {
  /** ISO timestamp. */
  t: string;
  level: LogLevel;
  /** Registry section id — also the folder this line lives in. */
  section: string;
  /** Stable machine code: an ErrorCode, or a domain event key for info logs. */
  code: string;
  /** Developer-facing message. Never sent to a client. */
  message: string;
  /** Request correlation id — the same value the user sees on screen. */
  traceId?: string;
  /** GraphQL operation name. */
  op?: string;
  /** Frontend route the request originated from. */
  route?: string;
  userId?: string;
  /** Duration of the operation, when known. */
  ms?: number;
  /** Where the record was produced. */
  origin: 'server' | 'client';
  /** Redacted, bounded structured detail. */
  context?: Record<string, unknown>;
  /** Server stack, split into lines. Never leaves this file. */
  stack?: string[];
}

const logger = new Logger('AppLog');

const ROOT = process.env.APP_LOG_DIR ?? join(process.cwd(), 'logs', 'app');
const RETENTION_DAYS = Number(process.env.APP_LOG_RETENTION_DAYS ?? 14);
const FLUSH_INTERVAL_MS = 1_000;
const FLUSH_THRESHOLD = 200;
/**
 * Back-pressure ceiling. If the disk is wedged or a runaway loop is logging
 * thousands of lines a second, the buffer must not grow until the process
 * dies of memory exhaustion — the log system taking down the app it exists to
 * observe is the worst possible failure. Past this point new entries are
 * dropped and the drop is itself reported once.
 */
const MAX_BUFFER = 20_000;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const HOUR_RE = /^\d{2}\.jsonl$/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}
function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

// ---------------------------------------------------------------------------
// Redaction
// ---------------------------------------------------------------------------

/**
 * Keys whose VALUES must never be written, at any depth. Matching is on the
 * key name, substring, case-insensitive — deliberately broad. A false positive
 * costs one redacted debug field; a false negative writes a live credential to
 * a file that an admin page then renders in a browser.
 */
const SECRET_KEY_RE =
  /pass|secret|token|authorization|cookie|otp|pin|cvv|card|iban|apikey|api_key|privatekey|credential|session/i;
const REDACTED = '[redacted]';
const MAX_STRING = 500;
const MAX_DEPTH = 4;
const MAX_KEYS = 40;

export function redact(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (depth >= MAX_DEPTH) return '[depth]';
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((v) => redact(v, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    let n = 0;
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (n++ >= MAX_KEYS) {
        out['…'] = '[truncated]';
        break;
      }
      out[k] = SECRET_KEY_RE.test(k) ? REDACTED : redact(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

function redactContext(
  context: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!context) return undefined;
  const out = redact(context) as Record<string, unknown>;
  return Object.keys(out).length > 0 ? out : undefined;
}

// ---------------------------------------------------------------------------
// Buffered writer
// ---------------------------------------------------------------------------

interface BufferedLine {
  section: string;
  day: string;
  hour: string;
  line: string;
}

let buffer: BufferedLine[] = [];
let flushTimer: NodeJS.Timeout | null = null;
let flushing = false;
let lastCleanupDay = '';
let droppedSinceReport = 0;

async function flush(): Promise<void> {
  if (flushing || buffer.length === 0) return;
  flushing = true;
  const batch = buffer;
  buffer = [];
  try {
    // Group by target file so a burst of 500 errors in one section is a single
    // append, not 500 syscalls.
    const groups = new Map<string, string[]>();
    for (const item of batch) {
      const key = `${item.section}/${item.day}/${item.hour}`;
      const arr = groups.get(key);
      if (arr) arr.push(item.line);
      else groups.set(key, [item.line]);
    }
    for (const [key, lines] of groups) {
      const [section, day, hour] = key.split('/');
      const dir = join(ROOT, section, day);
      await mkdir(dir, { recursive: true });
      await appendFile(join(dir, `${hour}.jsonl`), lines.join('\n') + '\n', 'utf8');
    }
  } catch (e) {
    logger.warn(`App log flush failed: ${(e as Error).message}`);
  } finally {
    flushing = false;
  }
}

function scheduleFlush(): void {
  if (buffer.length >= FLUSH_THRESHOLD) {
    void flush();
    return;
  }
  if (flushTimer) return;
  flushTimer = setInterval(() => {
    void flush();
    if (buffer.length === 0 && flushTimer && !flushing) {
      clearInterval(flushTimer);
      flushTimer = null;
    }
  }, FLUSH_INTERVAL_MS);
  flushTimer.unref();
}

/** Delete day folders older than the retention window. Runs once per day. */
async function cleanupOldDays(today: string): Promise<void> {
  if (lastCleanupDay === today) return;
  lastCleanupDay = today;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - RETENTION_DAYS);
  const cutoffKey = dayKey(cutoff);
  for (const section of await listSectionFolders()) {
    try {
      const days = await readdir(join(ROOT, section), { withFileTypes: true });
      for (const d of days) {
        if (d.isDirectory() && DAY_RE.test(d.name) && d.name < cutoffKey) {
          await rm(join(ROOT, section, d.name), { recursive: true, force: true });
          logger.log(`App log retention: deleted ${section}/${d.name}`);
        }
      }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
        logger.warn(`App log cleanup failed for ${section}: ${(e as Error).message}`);
      }
    }
  }
}

async function listSectionFolders(): Promise<string[]> {
  try {
    const entries = await readdir(ROOT, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export const appLog = {
  /**
   * Queue an entry. Cheap and total: one push, never awaits disk, never
   * throws. Callers use AppLoggerService / the GraphQL formatter rather than
   * this directly.
   */
  write(entry: AppLogEntry): void {
    const section = isKnownSection(entry.section)
      ? entry.section
      : GENERAL_SECTION;

    if (buffer.length >= MAX_BUFFER) {
      // Report the first drop of a storm, then stay quiet until it clears.
      if (droppedSinceReport === 0) {
        logger.error(
          `App log buffer full (${MAX_BUFFER}) — dropping entries. Disk stalled or a logging loop is running.`,
        );
      }
      droppedSinceReport++;
      return;
    }
    if (droppedSinceReport > 0) {
      logger.warn(`App log buffer recovered — ${droppedSinceReport} entries were dropped.`);
      droppedSinceReport = 0;
    }

    const now = new Date();
    const day = dayKey(now);
    const safe: AppLogEntry = {
      ...entry,
      section,
      message: String(entry.message).slice(0, 2_000),
      context: redactContext(entry.context),
      stack: entry.stack?.slice(0, 40),
    };
    buffer.push({
      section,
      day,
      hour: pad2(now.getHours()),
      line: JSON.stringify(safe),
    });
    void cleanupOldDays(day);
    scheduleFlush();
  },

  /** Force pending entries to disk (shutdown hook / before an admin read). */
  async flushNow(): Promise<void> {
    await flush();
  },

  // ------------------------------------------------------------------ read
  // Cold, permission-gated admin paths.

  /** Sections that actually have files on disk, in registry order. */
  async listSections(): Promise<string[]> {
    const present = new Set(await listSectionFolders());
    return LOG_SECTION_IDS.filter((id) => present.has(id));
  },

  /** Days with logs, newest first. Union across sections (or one section). */
  async listDays(section?: string): Promise<string[]> {
    const sections = section ? [section] : await listSectionFolders();
    const days = new Set<string>();
    for (const s of sections) {
      try {
        const entries = await readdir(join(ROOT, s), { withFileTypes: true });
        for (const e of entries) {
          if (e.isDirectory() && DAY_RE.test(e.name)) days.add(e.name);
        }
      } catch {
        /* section folder gone — skip */
      }
    }
    return [...days].sort().reverse();
  },

  /** Hours ("00".."23") with logs for a day, newest first. */
  async listHours(day: string, section?: string): Promise<string[]> {
    if (!DAY_RE.test(day)) return [];
    const sections = section ? [section] : await listSectionFolders();
    const hours = new Set<string>();
    for (const s of sections) {
      try {
        const files = await readdir(join(ROOT, s, day));
        for (const f of files) if (HOUR_RE.test(f)) hours.add(f.slice(0, 2));
      } catch {
        /* no logs for this section/day */
      }
    }
    return [...hours].sort().reverse();
  },

  /**
   * Filtered, paginated entries.
   *
   * Reads at most (sections × 24) files for a day. With hourly rotation each
   * file is small; the admin UI defaults to a single day and, once a section
   * tab is picked, a single section — so the common read touches ≤24 files.
   */
  async readEntries(options: {
    day: string;
    hour?: string;
    sections?: string[];
    levels?: LogLevel[];
    /** Case-insensitive substring over message + code + op + route. */
    search?: string;
    traceId?: string;
    code?: string;
    offset: number;
    limit: number;
  }): Promise<{ entries: AppLogEntry[]; total: number }> {
    const { day, hour, offset, limit } = options;
    if (!DAY_RE.test(day)) return { entries: [], total: 0 };

    const sections =
      options.sections?.length
        ? options.sections.filter(isKnownSection)
        : await listSectionFolders();
    const hours = hour !== undefined ? [pad2(Number(hour))] : null;
    const levels = options.levels?.length ? new Set(options.levels) : null;
    const needle = options.search?.trim().toLowerCase();

    const all: AppLogEntry[] = [];
    for (const section of sections) {
      const sectionHours = hours ?? (await this.listHours(day, section));
      for (const h of sectionHours) {
        let content: string;
        try {
          content = await readFile(join(ROOT, section, day, `${h}.jsonl`), 'utf8');
        } catch {
          continue;
        }
        for (const line of content.split('\n')) {
          if (!line) continue;
          let entry: AppLogEntry;
          try {
            entry = JSON.parse(line) as AppLogEntry;
          } catch {
            continue; // torn line (crash mid-write)
          }
          if (levels && !levels.has(entry.level)) continue;
          if (options.traceId && entry.traceId !== options.traceId) continue;
          if (options.code && entry.code !== options.code) continue;
          if (needle) {
            const haystack = `${entry.message} ${entry.code} ${entry.op ?? ''} ${entry.route ?? ''}`.toLowerCase();
            if (!haystack.includes(needle)) continue;
          }
          all.push(entry);
        }
      }
    }

    // Newest first. Files are append-ordered, but we merged several sections,
    // so sort by timestamp rather than reversing.
    all.sort((a, b) => (a.t < b.t ? 1 : a.t > b.t ? -1 : 0));
    return { entries: all.slice(offset, offset + limit), total: all.length };
  },

  /** Bytes on disk per section — shown on the management page. */
  async sizes(): Promise<Array<{ section: string; bytes: number; files: number }>> {
    const out: Array<{ section: string; bytes: number; files: number }> = [];
    for (const section of await listSectionFolders()) {
      let bytes = 0;
      let files = 0;
      try {
        const days = await readdir(join(ROOT, section), { withFileTypes: true });
        for (const d of days) {
          if (!d.isDirectory() || !DAY_RE.test(d.name)) continue;
          const hourFiles = await readdir(join(ROOT, section, d.name));
          for (const f of hourFiles) {
            if (!HOUR_RE.test(f)) continue;
            const s = await stat(join(ROOT, section, d.name, f));
            bytes += s.size;
            files++;
          }
        }
      } catch {
        continue;
      }
      out.push({ section, bytes, files });
    }
    return out.sort((a, b) => b.bytes - a.bytes);
  },

  /**
   * Delete logs. `section` scopes to one bucket, `day` to one date; omitting
   * both wipes everything. Returns folders removed. Drops the pending buffer
   * first so an in-flight flush cannot resurrect a file we just deleted.
   */
  async purge(opts: { section?: string; day?: string } = {}): Promise<number> {
    buffer = [];
    lastCleanupDay = '';
    const sections = opts.section ? [opts.section] : await listSectionFolders();
    let deleted = 0;
    for (const s of sections) {
      if (!isKnownSection(s)) continue;
      const target = opts.day ? join(ROOT, s, opts.day) : join(ROOT, s);
      if (opts.day && !DAY_RE.test(opts.day)) continue;
      try {
        await rm(target, { recursive: true, force: true });
        deleted++;
      } catch (e) {
        logger.warn(`Purge failed for ${target}: ${(e as Error).message}`);
      }
    }
    logger.log(
      `App logs purged: ${deleted} folder(s) [${opts.section ?? 'all sections'}${opts.day ? ` / ${opts.day}` : ''}]`,
    );
    return deleted;
  },
};
