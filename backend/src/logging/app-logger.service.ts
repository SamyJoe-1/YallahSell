import { Injectable, Logger } from '@nestjs/common';
import { appLog, type AppLogEntry, type LogLevel } from './app-log';
import { logContext } from './log-context';
import { resolveSection } from './log-sections';

export interface LogMeta {
  /** Force a section; otherwise it is derived from the live request context. */
  section?: string;
  /** Structured detail — redacted and bounded before it reaches disk. */
  context?: Record<string, unknown>;
  /** Duration of the thing being reported, when meaningful. */
  ms?: number;
  /** Attach the cause's stack (error level only; never leaves the file). */
  error?: unknown;
}

/**
 * The one way application code writes to the classified log pipeline.
 *
 * WHAT BELONGS AT EACH LEVEL — this is a policy, not a preference, because a
 * log file nobody can read is the same as no log file:
 *
 *   error — something failed and a user or a job did not get what it asked
 *           for. Always actionable.
 *   warn  — degraded but survived: a retry succeeded, Redis was down and we
 *           fell through to MySQL, a third party answered slowly, input was
 *           rejected in a way that suggests a real problem upstream.
 *   info  — NOTABLE BUSINESS EVENTS ONLY. Integration syncs, cron runs, queue
 *           batches, payouts, settings changes, cache flushes. Things you
 *           would want an accurate history of when someone asks "did the
 *           Shopify sync actually run at 3am, and what did it do?".
 *
 * `info` is explicitly NOT a request trace. "Fetched 120 products" is noise:
 * it happens constantly, nobody reads it, and at scale it buries the events
 * that matter under gigabytes. Per-request timing already has a home —
 * Performance Logging (perf_log_mode) — and duplicating it here would make
 * both worse. If you are about to log something that happens on every page
 * view, it does not belong at info.
 */
@Injectable()
export class AppLoggerService {
  /** Mirrors to the Nest console logger so `npm run dev` still shows faults. */
  private readonly console = new Logger('App');

  error(code: string, message: string, meta: LogMeta = {}): void {
    this.emit('error', code, message, meta);
    this.console.error(`[${code}] ${message}`);
  }

  warn(code: string, message: string, meta: LogMeta = {}): void {
    this.emit('warn', code, message, meta);
  }

  /** Notable business event — see the level policy above before adding one. */
  info(code: string, message: string, meta: LogMeta = {}): void {
    this.emit('info', code, message, meta);
  }

  private emit(
    level: LogLevel,
    code: string,
    message: string,
    meta: LogMeta,
  ): void {
    const ctx = logContext.get();
    const entry: AppLogEntry = {
      t: new Date().toISOString(),
      level,
      section: resolveSection({
        section: meta.section ?? ctx?.section,
        op: ctx?.op,
        route: ctx?.route,
      }),
      code,
      message,
      traceId: ctx?.traceId,
      op: ctx?.op,
      route: ctx?.route,
      userId: ctx?.userId,
      ms: meta.ms,
      origin: 'server',
      context: meta.context,
      stack:
        level === 'error' && meta.error instanceof Error
          ? meta.error.stack?.split('\n').map((l) => l.trim())
          : undefined,
    };
    appLog.write(entry);
  }
}
