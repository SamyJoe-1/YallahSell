"use client";

import * as React from "react";
import { PanelError } from "@/components/feedback/Fallbacks";
import { reportClientError } from "@/lib/api/report";
import { getRuntimeConfig, refreshRuntimeConfig } from "@/lib/runtime-config";
import { diagError } from "@/lib/diag";

/**
 * THE piece that makes a failed dashboard page stop looking like a failed app.
 *
 * `error.tsx` wraps a segment's page/loading/nested-layouts but NOT the layout
 * at its own level — so placing it here, under /dashboard, means the shell
 * (sidebar, navbar, notifications, theme, navigation) keeps rendering and only
 * the content slot is replaced. The root app/error.tsx cannot do this: it sits
 * above the dashboard layout, so it blanks the entire screen. Same file
 * convention, completely different user experience, purely because of where it
 * lives in the tree.
 *
 * Retry uses `unstable_retry()` rather than `reset()`: the failures we actually
 * see here are server-side (a query that threw, an unreachable API), and
 * `reset()` only re-renders with the same failed payload — it cannot recover
 * from a Server Component error. Retrying re-fetches, which is the only thing
 * that can genuinely fix it.
 */
export default function DashboardError({
  error,
  unstable_retry,
  reset,
}: {
  error: Error & { digest?: string };
  unstable_retry?: () => void;
  reset: () => void;
}) {
  const [debugMode, setDebugMode] = React.useState(getRuntimeConfig().debugMode);

  React.useEffect(() => {
    diagError("dashboard-page", error.message, error);
    reportClientError({
      code: "PAGE_CRASH",
      message: error.message || "Dashboard page failed to render",
      source: "dashboard-page",
      stack: error.stack,
      traceId: error.digest,
    });
    void refreshRuntimeConfig().then((c) => setDebugMode(c.debugMode));
  }, [error]);

  const retry = unstable_retry ?? reset;

  return (
    <>
      <PanelError
        title="This page couldn’t load"
        description="Something on our side didn’t respond. Your dashboard is still working — the rest of the menu is fine, and you can try this page again."
        reference={error.digest}
        onRetry={() => retry()}
      />

      {/* Developer detail is gated behind the super-admin Debug Mode flag and
          never shipped to a normal user — the whole point of §7. */}
      {debugMode && (
        <div className="mx-auto mb-8 max-w-2xl space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-4 text-start font-mono text-xs">
          <p className="font-semibold text-[var(--color-danger)]">
            {error.name}: {error.message}
          </p>
          {error.digest && (
            <p className="text-[var(--text-muted)]">digest: {error.digest}</p>
          )}
          {error.stack && (
            <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all text-[var(--text-muted)]">
              {error.stack}
            </pre>
          )}
        </div>
      )}
    </>
  );
}
