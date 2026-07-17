"use client";

import * as React from "react";
import { ErrorState } from "@/components/feedback/ErrorState";
import { getRuntimeConfig, refreshRuntimeConfig } from "@/lib/runtime-config";
import { diagError } from "@/lib/diag";

/**
 * Segment error boundary (500). Default: friendly branded screen only. When
 * the super-admin Debug Mode flag is ON it also renders the full developer
 * detail (message, digest, stack) — never exposed to normal users (doctrine §7).
 */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [debugMode, setDebugMode] = React.useState(getRuntimeConfig().debugMode);

  React.useEffect(() => {
    diagError("render", error.message, error);
    void refreshRuntimeConfig().then((c) => setDebugMode(c.debugMode));
  }, [error]);

  return (
    <ErrorState
      code={500}
      reset={reset}
      description={
        debugMode
          ? "Debug Mode is ON — full error detail is shown below."
          : undefined
      }
    >
      {debugMode && (
        <div className="mx-auto mt-8 max-w-lg space-y-2 rounded-[var(--radius-md,12px)] border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-4 text-start font-mono text-xs">
          <p className="font-semibold text-danger">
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
    </ErrorState>
  );
}
