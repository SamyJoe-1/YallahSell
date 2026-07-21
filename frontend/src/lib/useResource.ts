"use client";

import * as React from "react";
import { NetworkError } from "./connection";
import { GraphQLError } from "./graphql";
import { notify } from "./notify";
import { reportClientError } from "./api/report";

/**
 * The standard way a client island loads data.
 *
 * WHY A HOOK AND NOT "just useEffect + useState in each component"
 * ----------------------------------------------------------------
 * Every island needs the same four things: a loading state, an error state
 * that does not take down the page, a retry, and cancellation so a resolved
 * request never writes into an unmounted component. Written ad hoc, each of
 * those is forgotten somewhere — and the one that is forgotten is the one that
 * produces the bug you cannot reproduce. Centralising it means "an island that
 * degrades correctly" is the default, not a thing you remember to do.
 *
 * WHAT IT DOES *NOT* DO
 * It does not throw to an error boundary. An island failing should render an
 * inline message, not unmount its parent tree. Boundaries stay for genuinely
 * unexpected render crashes; a failed fetch is expected and handled here.
 */

export interface ResourceState<T> {
  data: T | undefined;
  loading: boolean;
  /** User-safe message. Never an exception string, never a stack. */
  error: string | null;
  /** traceId from the API, for the "ref" line under an error. */
  reference: string | null;
  /** Re-run the loader. Safe to call from a Retry button. */
  reload: () => void;
}

export interface ResourceOptions {
  /** Skip loading until true (e.g. a panel that only fetches when opened). */
  enabled?: boolean;
  /** Island name used for log classification if the load fails. */
  source?: string;
  /** Also raise a toast on failure. Off by default — see below. */
  toastOnError?: boolean;
  /** Poll interval in ms. Paused while the tab is hidden. */
  refreshMs?: number;
}

/**
 * Turn any thrown value into something a human should read.
 *
 * The mapping is the whole "never show the user code" rule in one function:
 * a transport failure and an internal 500 both become plain language, and only
 * deliberate, user-safe domain messages (validation, forbidden, not found) are
 * passed through as written.
 */
export function friendlyMessage(e: unknown): {
  message: string;
  reference: string | null;
} {
  if (e instanceof NetworkError) {
    return {
      message: "We can’t reach the server right now.",
      reference: null,
    };
  }
  if (e instanceof GraphQLError) {
    const safe = new Set([
      "VALIDATION_ERROR",
      "FORBIDDEN",
      "NOT_FOUND",
      "CONFLICT",
      "RATE_LIMITED",
      "OTP_INVALID",
      "OTP_EXPIRED",
      "OTP_THROTTLED",
      "INVALID_CREDENTIALS",
      "EMAIL_NOT_VERIFIED",
      "ACCOUNT_DISABLED",
    ]);
    return {
      message: safe.has(e.code)
        ? e.message
        : "Something went wrong on our side.",
      reference: e.traceId ?? null,
    };
  }
  return { message: "Something went wrong.", reference: null };
}

export function useResource<T>(
  loader: () => Promise<T>,
  deps: React.DependencyList,
  options: ResourceOptions = {},
): ResourceState<T> {
  const { enabled = true, source, toastOnError = false, refreshMs } = options;

  const [data, setData] = React.useState<T | undefined>(undefined);
  const [loading, setLoading] = React.useState(enabled);
  const [error, setError] = React.useState<string | null>(null);
  const [reference, setReference] = React.useState<string | null>(null);
  const [nonce, setNonce] = React.useState(0);

  // The loader identity changes on every render for inline arrow functions,
  // which is the classic infinite-refetch trap. The caller's `deps` are the
  // contract for when a reload is warranted; the ref keeps the latest closure
  // without making it a dependency.
  const loaderRef = React.useRef(loader);
  loaderRef.current = loader;

  React.useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);

    loaderRef
      .current()
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError(null);
        setReference(null);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        const { message, reference: ref } = friendlyMessage(e);
        setError(message);
        setReference(ref);
        // A failed load is worth a log line but not an alarm: the island is
        // already showing its own inline error, and a toast on top of visible
        // feedback is noise. Callers opt in when the failure is invisible.
        if (toastOnError) notify.error(message, { reference: ref ?? undefined });
        reportClientError({
          code: e instanceof NetworkError ? "LOAD_NETWORK" : "LOAD_FAILED",
          message: e instanceof Error ? e.message : String(e),
          source,
          traceId: ref ?? undefined,
          level: "warn",
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      // Cancellation is the difference between a clean unmount and a state
      // update on a dead component — and, on a fast-navigating dashboard, a
      // stale response overwriting fresh data.
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled, nonce]);

  // Polling pauses while the tab is hidden: a background tab left open
  // overnight would otherwise issue thousands of pointless requests — the
  // per-user cost that becomes a capacity problem at ×100 users.
  React.useEffect(() => {
    if (!refreshMs || !enabled) return;
    let id: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      id ??= setInterval(() => setNonce((n) => n + 1), refreshMs);
    };
    const stop = () => {
      if (id) clearInterval(id);
      id = null;
    };
    const onVisibility = () =>
      document.visibilityState === "visible" ? start() : stop();
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refreshMs, enabled]);

  const reload = React.useCallback(() => setNonce((n) => n + 1), []);

  return { data, loading, error, reference, reload };
}

/**
 * Mutation companion. Mutations are user-initiated and often have no visible
 * surface of their own, so unlike loads they DO announce themselves: a toast
 * on success when asked, and always on failure.
 */
export function useAction<TArgs extends unknown[], TResult>(
  action: (...args: TArgs) => Promise<TResult>,
  options: { source?: string; successMessage?: string } = {},
): {
  run: (...args: TArgs) => Promise<TResult | undefined>;
  pending: boolean;
} {
  const [pending, setPending] = React.useState(false);
  const actionRef = React.useRef(action);
  actionRef.current = action;

  const run = React.useCallback(
    async (...args: TArgs): Promise<TResult | undefined> => {
      setPending(true);
      try {
        const result = await actionRef.current(...args);
        if (options.successMessage) notify.success(options.successMessage);
        return result;
      } catch (e) {
        const { message, reference } = friendlyMessage(e);
        notify.error(message, { reference: reference ?? undefined });
        reportClientError({
          code: "ACTION_FAILED",
          message: e instanceof Error ? e.message : String(e),
          source: options.source,
          traceId: reference ?? undefined,
        });
        return undefined;
      } finally {
        setPending(false);
      }
    },
    [options.source, options.successMessage],
  );

  return { run, pending };
}
