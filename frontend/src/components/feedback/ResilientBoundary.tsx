"use client";

import * as React from "react";
import { unstable_catchError, type ErrorInfo } from "next/error";
import { reportClientError } from "@/lib/api/report";
import { InlineError, PanelError } from "./Fallbacks";

/**
 * Island error boundaries — the core of "one broken part is not a broken app".
 *
 * WHY `unstable_catchError` AND NOT A HAND-ROLLED CLASS BOUNDARY
 * --------------------------------------------------------------
 * A plain React error boundary catches EVERYTHING thrown during render — and
 * in the App Router, `redirect()` and `notFound()` work by throwing. A custom
 * boundary silently swallows them, so a redirect renders as "something went
 * wrong" instead of navigating. Next's own wrapper knows those sentinels,
 * clears its error state on client navigation (otherwise a widget that failed
 * once stays failed after the user navigates away and back), and its retry
 * re-runs the server render inside a transition, which a class boundary's
 * setState cannot do.
 *
 * USAGE
 *   <IslandBoundary source="notifications">
 *     <NotificationsPanel />
 *   </IslandBoundary>
 *
 *   <ContentBoundary source="orders-table">
 *     <OrdersTable />
 *   </ContentBoundary>
 *
 * Both report to the backend log pipeline (section `frontend`) on mount of the
 * fallback, so a crash the user shrugged off still reaches an operator.
 */

function useReport(error: Error, source: string, level: "error" | "warn") {
  React.useEffect(() => {
    reportClientError({
      code: "RENDER_CRASH",
      message: error.message || "Component failed to render",
      source,
      stack: error.stack,
      level,
      // `digest` is Next's server-side hash — it is what ties this client
      // fallback to the server log line for the same failure.
      traceId: (error as Error & { digest?: string }).digest,
    });
  }, [error, source, level]);
}

/**
 * Small, quiet, in place. For widgets whose absence does not stop the user:
 * the notifications panel, a stat card, a search suggestion list.
 *
 * Reported at `warn`, not `error`: a degraded widget is not an outage, and
 * logging it as an error would put the error-rate card in the red for
 * something nobody noticed.
 */
export const IslandBoundary = unstable_catchError(function IslandFallback(
  props: { source: string; message?: string; compact?: boolean },
  { error, unstable_retry }: ErrorInfo,
) {
  useReport(error, props.source, "warn");
  return (
    <InlineError
      message={props.message ?? "Couldn’t load this right now"}
      compact={props.compact}
      onRetry={() => unstable_retry()}
    />
  );
});

/**
 * Boxed, centered, with retry + contact. For a page's main content area, when
 * the surrounding layout is healthy and must stay on screen.
 */
export const ContentBoundary = unstable_catchError(function ContentFallback(
  props: { source: string; title?: string; description?: string },
  { error, unstable_retry }: ErrorInfo,
) {
  useReport(error, props.source, "error");
  return (
    <PanelError
      title={props.title}
      description={props.description}
      reference={(error as Error & { digest?: string }).digest}
      onRetry={() => unstable_retry()}
    />
  );
});
