import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

/**
 * Per-request correlation store.
 *
 * WHY THE traceId MOVED HERE
 * ---------------------------
 * It used to be minted inside `formatGraphqlError`, at the moment the error
 * was serialized. That made the id in the user's face a DIFFERENT id from the
 * one in any other record of the same request — and an id you cannot search by
 * is decoration, not observability. The id is now minted once when the request
 * enters, so the friendly on-screen "reference: 3f2a…" is literally the value
 * you paste into the log filter, and every log line, stat counter and perf
 * record for that request carries it.
 *
 * Cost: one AsyncLocalStorage.run + one randomUUID per GraphQL request
 * (~1µs). That is paid unconditionally because correlation you can switch off
 * is correlation you don't have when the incident happens — and the incident
 * is exactly when nobody remembers to switch it on.
 *
 * Module-level singleton rather than DI, for the same reason as
 * common/runtime-flags.ts: Apollo plugins, the Prisma hook and `formatError`
 * are wired at bootstrap, outside Nest's injector.
 */
export interface LogRequestContext {
  traceId: string;
  /** GraphQL operation name, filled in once Apollo has parsed the document. */
  op?: string;
  /** Frontend route the request came from (x-cs-page header). */
  route?: string;
  /** Caller's IANA timezone (x-cs-tz header, validated). Read by DateTimeScalar. */
  tz?: string;
  /** Authenticated user id, filled in by the auth guard. */
  userId?: string;
  /** Explicit section override set by a resolver/service (@LogSection). */
  section?: string;
}

const als = new AsyncLocalStorage<LogRequestContext>();

export const logContext = {
  /** Wrap a request in a fresh context. Returns the minted traceId. */
  run<T>(seed: Partial<LogRequestContext>, fn: () => T): T {
    return als.run({ traceId: randomUUID(), ...seed }, fn);
  },

  /** Current context, or undefined outside a request (cron, boot, workers). */
  get(): LogRequestContext | undefined {
    return als.getStore();
  },

  /**
   * The id to show the user and stamp on every record. Falls back to a fresh
   * uuid outside a request context so an id is never absent — an error with no
   * reference is an error the user cannot report and you cannot find.
   */
  traceId(): string {
    return als.getStore()?.traceId ?? randomUUID();
  },

  /** Enrich the live context (no-op outside a request). */
  set(patch: Partial<LogRequestContext>): void {
    const store = als.getStore();
    if (!store) return;
    Object.assign(store, patch);
  },
};
