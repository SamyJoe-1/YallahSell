"use client";

/**
 * Report a React error-boundary catch into the platform logging system.
 *
 * WHY THIS EXISTS
 * ---------------
 * `error.tsx` boundaries used to render `CatalogError` and write NOTHING
 * anywhere. That is the worst possible combination: the visitor sees "we
 * couldn't load the catalog", and the operator sees an empty log and has no
 * idea anything happened — which is exactly how a 10-minute database fix
 * turned into hours of blind guessing on 2026-08-24.
 *
 * Every other failure path in this app already reports (see `fetchFacetsSafe`
 * and `fetchProductsSafe` in catalog.ts). The boundaries were the one hole,
 * and they are the path that catches EVERYTHING the safe wrappers don't —
 * render crashes, layout throws, client-side navigation failures.
 *
 * ▲ THE DIGEST IS THE POINT.
 * In production React refuses to send a Server Component's real error message
 * to the browser (it could leak internals), replacing it with a generic string
 * plus a `digest` hash. That digest is ALSO printed in the server's own log for
 * the same error, so it is the only thing that can correlate "what the visitor
 * saw" with "what actually threw". Reporting the message without it produces a
 * log line that says nothing. It is included first for that reason.
 *
 * Fire-and-forget, never throws, never blocks the error screen from rendering
 * — a reporter that can break the page it is reporting on is worse than no
 * reporter at all. `reportFault` already guarantees this; the `useEffect` keeps
 * it out of the render pass entirely.
 */
import { useEffect } from "react";
import { reportFault } from "./log";

export function useBoundaryFault(
  error: Error & { digest?: string },
  source: string,
): void {
  useEffect(() => {
    reportFault({
      // One stable code for every boundary catch, so the dashboard can filter
      // "the page actually broke for a visitor" in one click. `source`
      // distinguishes WHICH boundary; `route` distinguishes where.
      code: "PAGE_RENDER_FAILED",
      message: error.digest
        ? `[digest=${error.digest}] ${error.message}`
        : error.message,
      route:
        typeof window !== "undefined"
          ? window.location.pathname + window.location.search
          : undefined,
      source,
    });
    // `error` identity changes per distinct caught error, which is exactly the
    // granularity we want to report at — a re-render of the same error must not
    // produce a second log line.
  }, [error, source]);
}
