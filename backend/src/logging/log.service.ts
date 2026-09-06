import { Injectable, OnModuleInit } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { appLog, type LogLevel } from './app-log';
import { LOG_SECTIONS } from './log-sections';
import { foldStats, logStats, statsKey } from './log-stats';
import type {
  LogStatsModel,
  LogSectionModel,
  LogSectionCount,
} from './log.models';

/**
 * Admin-facing read/aggregate layer for the log pipeline, plus the wiring that
 * gives the (DI-free) stat counters their Redis sink.
 *
 * CACHE POLICY (doctrine §5.1 — every service states one)
 * - `logSections()` / `stats()` counts: key `logs:v1:day:{day}:counts`, TTL 30s,
 *   invalidated implicitly by that TTL and explicitly on purge. These require
 *   scanning up to 24 files per section; without the cache, leaving the logs
 *   page open with a 10s refresh would re-read the whole day's logs every 10s.
 *   30s is short enough that an admin watching an incident sees movement, long
 *   enough that the scan cost is amortised.
 * - Raw entry reads are NOT cached: they are filtered, paginated and expected
 *   to be fresh — an admin refreshing during an incident must see the line that
 *   just landed, not a 30s-old snapshot.
 */
@Injectable()
export class LogService implements OnModuleInit {
  private static readonly COUNTS_TTL_SEC = 30;

  constructor(private readonly cache: CacheService) {}

  onModuleInit(): void {
    // The counters live in a bootstrap-time singleton (Apollo plugins use
    // them), so they cannot inject CacheService — hand them a narrow sink.
    const cache = this.cache;
    logStats.setSink({
      // Reflects the REAL Redis state rather than always claiming healthy.
      // It matters: the counters hold their accumulated deltas (bounded by
      // their own cardinality cap) while the store is away and fold them in
      // when it returns, so a 30-second Redis blip no longer silently zeroes
      // that window's failure rate. A stat page that quietly loses the data
      // for exactly the period something was wrong is worse than one that
      // admits it has none.
      get available() {
        return cache.isUp;
      },
      incrMany: (key, deltas, ttlSec) => cache.hincrBatch(key, deltas, ttlSec),
      readHash: (key) => cache.hgetall(key),
      drop: (key) => cache.del(key),
    });
  }

  /** Registry sections joined with their on-disk footprint. */
  async listSections(): Promise<LogSectionModel[]> {
    const sizes = new Map(
      (await appLog.sizes()).map((s) => [s.section, s]),
    );
    return LOG_SECTIONS.map((s) => ({
      id: s.id,
      label: s.label,
      description: s.description,
      bytes: sizes.get(s.id)?.bytes ?? 0,
      files: sizes.get(s.id)?.files ?? 0,
    }));
  }

  /** Failure-rate counters + on-disk level counts for one day. */
  async stats(day: string): Promise<LogStatsModel> {
    await appLog.flushNow();
    const [hash, counts] = await Promise.all([
      logStats.read(day),
      this.levelCounts(day),
    ]);
    const folded = foldStats(hash);
    return {
      available: folded.available,
      day,
      total: folded.total,
      sections: folded.sections,
      // Top 20 is what a human can actually scan; the full list is available
      // by filtering. Returning every operation ever seen is a payload, not
      // information.
      operations: folded.operations.slice(0, 20),
      routes: folded.routes.slice(0, 20),
      ...counts,
    };
  }

  private async levelCounts(day: string): Promise<{
    errors: number;
    warnings: number;
    infos: number;
    sectionCounts: LogSectionCount[];
  }> {
    return this.cache.getOrLoad(
      // v1: shape changed (per-section breakdown added) — a bump so a running
      // instance doesn't serve a v0 object missing `sectionCounts`.
      `logs:v1:day:${day}:counts`,
      LogService.COUNTS_TTL_SEC,
      async () => {
        const tally: Record<LogLevel, number> = { error: 0, warn: 0, info: 0 };
        const bySection = new Map<string, Record<LogLevel, number>>();
        // Page through the day rather than materialising it: a busy day can
        // hold far more lines than we want resident at once.
        let offset = 0;
        const PAGE = 500;
        for (;;) {
          const { entries, total } = await appLog.readEntries({
            day,
            offset,
            limit: PAGE,
          });
          for (const e of entries) {
            if (!(e.level in tally)) continue;
            tally[e.level]++;
            let row = bySection.get(e.section);
            if (!row) {
              row = { error: 0, warn: 0, info: 0 };
              bySection.set(e.section, row);
            }
            row[e.level]++;
          }
          offset += PAGE;
          if (offset >= total || entries.length === 0) break;
        }
        return {
          errors: tally.error,
          warnings: tally.warn,
          infos: tally.info,
          sectionCounts: [...bySection.entries()].map(([section, r]) => ({
            section,
            errors: r.error,
            warnings: r.warn,
            infos: r.info,
          })),
        };
      },
    );
  }

  /** Clear logs (and optionally the counters) for a scope. */
  async clear(opts: {
    section?: string;
    day?: string;
    resetStats?: boolean;
  }): Promise<number> {
    const deleted = await appLog.purge({
      section: opts.section,
      day: opts.day,
    });
    if (opts.resetStats && opts.day) await logStats.reset(opts.day);
    if (opts.day) await this.cache.del(`logs:v1:day:${opts.day}:counts`);
    else {
      // Whole-history wipe: the per-day count caches are short-lived, so
      // letting them expire is cheaper and safer than a keyspace scan.
      await logStats.flushNow();
    }
    return deleted;
  }

  /** Days that have logs, newest first. */
  listDays(section?: string): Promise<string[]> {
    return appLog.listDays(section);
  }

  listHours(day: string, section?: string): Promise<string[]> {
    return appLog.listHours(day, section);
  }

  statsKeyFor(day: string): string {
    return statsKey(day);
  }
}
