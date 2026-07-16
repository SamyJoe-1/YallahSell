"use client";

/**
 * Client performance telemetry — the frontend half of perf_log_mode.
 *
 * Maintains a per-navigation correlation id (navId) + current route, which the
 * GraphQL client attaches to every request as x-cs-nav / x-cs-page headers.
 * The backend stamps them onto each operation record, so a log entry reads:
 * "user was on /products (navigation N) and ran GetProducts, which executed
 * these SQL queries". Page loads themselves are reported via the public
 * RecordPageView mutation:
 *   - full loads (refresh / first visit): TTFB, FCP, LCP, DOM-ready, load
 *   - SPA navigations: begin→commit duration measured by NavigationLoader
 *
 * Uses plain fetch (not graphql.ts) — this module sits below the GraphQL
 * client in the dependency graph, mirroring runtime-config.ts.
 */
import { getRuntimeConfig } from "./runtime-config";
import { diagLog } from "./diag";

const GRAPHQL_URL =
  process.env.NEXT_PUBLIC_GRAPHQL_URL ?? "http://localhost:4000/graphql";

function newNavId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function currentRoute(): string {
  return (window.location.pathname + window.location.search).slice(0, 512);
}

let navId = "";
let page = "";

/** Correlation headers attached by the GraphQL client to every request. */
export function getPerfHeaders(): Record<string, string> {
  if (typeof window === "undefined" || !navId) return {};
  return { "x-cs-nav": navId, "x-cs-page": page };
}

const PAGE_VIEW_MUTATION = `mutation RecordPageView($input: RecordPageViewInput!) {
  recordPageView(input: $input)
}`;

interface PageViewPayload {
  navId: string;
  page: string;
  navType: "full" | "spa";
  durationMs: number;
  ttfbMs?: number;
  fcpMs?: number;
  lcpMs?: number;
  domReadyMs?: number;
}

function sendPageView(payload: PageViewPayload): void {
  if (!getRuntimeConfig().perfLogMode) return;
  diagLog(
    "nav",
    `${payload.navType} → ${payload.page} · ${Math.round(payload.durationMs)}ms`,
  );
  // Fire-and-forget; keepalive lets a pagehide-triggered report survive.
  void fetch(GRAPHQL_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: PAGE_VIEW_MUTATION, variables: { input: payload } }),
    keepalive: true,
  }).catch(() => {
    /* telemetry must never break the app */
  });
}

/**
 * Called by NavigationLoader when a navigation commits.
 * `ms` is begin→commit duration, or null when the commit wasn't a measured
 * SPA navigation (initial hydration = the full load owns that report).
 */
export function onNavigationCommit(url: string, ms: number | null): void {
  if (ms === null) {
    page = url.slice(0, 512); // keep route current; navId stays (full load owns it)
    return;
  }
  navId = newNavId();
  page = url.slice(0, 512);
  sendPageView({
    navId,
    page,
    navType: "spa",
    durationMs: ms,
  });
}

// ---------------------------------------------------------------------------
// Full document load (refresh / first visit)
// ---------------------------------------------------------------------------

let booted = false;
let reported = false;
let lcpMs: number | undefined;

function reportFullLoad(): void {
  if (reported) return;
  reported = true;
  const nav = performance.getEntriesByType("navigation")[0] as
    | PerformanceNavigationTiming
    | undefined;
  if (!nav) return;
  const fcp = performance.getEntriesByName("first-contentful-paint")[0];
  sendPageView({
    navId,
    page,
    navType: "full",
    // loadEventEnd can be 0 if the report fires before `load` settles
    // (pagehide path) — fall back to "time so far".
    durationMs: nav.loadEventEnd > 0 ? nav.loadEventEnd : performance.now(),
    ttfbMs: nav.responseStart > 0 ? nav.responseStart : undefined,
    domReadyMs: nav.domContentLoadedEventEnd > 0 ? nav.domContentLoadedEventEnd : undefined,
    fcpMs: fcp ? fcp.startTime : undefined,
    lcpMs,
  });
}

/** Boot once per tab (idempotent). Called from DiagnosticsBoot. */
export function initPerfTelemetry(): void {
  if (booted || typeof window === "undefined") return;
  booted = true;
  navId = newNavId();
  page = currentRoute();

  // LCP settles over time; keep the latest candidate until we report.
  try {
    new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last) lcpMs = last.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
  } catch {
    /* not supported — lcpMs stays undefined */
  }

  // Report shortly after `load` (lets LCP + runtime-config settle); pagehide
  // is the fallback for tabs closed before that.
  const schedule = () => setTimeout(reportFullLoad, 2_000);
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
  window.addEventListener("pagehide", reportFullLoad);
}
