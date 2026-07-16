"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardTitle, CardDescription } from "@/components/ui/Card";
import { getRuntimeConfig, refreshRuntimeConfig } from "@/lib/runtime-config";
import { diagError } from "@/lib/diag";

/**
 * Global error boundary. Default: friendly message only. When the
 * super-admin Debug Mode flag is ON it renders the full developer view
 * (message, digest, stack) instead.
 */
export default function GlobalError({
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
    <div className="cs-spotlight grid min-h-dvh place-items-center px-4">
      <Card className="w-full max-w-2xl">
        <CardBody className="space-y-4">
          <div>
            <CardTitle>Something went wrong</CardTitle>
            <CardDescription>
              {debugMode
                ? "Debug Mode is ON — full error detail below."
                : "An unexpected error occurred. Please try again."}
            </CardDescription>
          </div>

          {debugMode && (
            <div className="space-y-3 rounded-[var(--radius-xs)] border border-[var(--border)] bg-[var(--surface-muted)] p-4 font-mono text-xs">
              <p className="font-semibold text-danger">
                {error.name}: {error.message}
              </p>
              {error.digest && <p className="text-[var(--text-muted)]">digest: {error.digest}</p>}
              {error.stack && (
                <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all text-[var(--text-muted)]">
                  {error.stack}
                </pre>
              )}
            </div>
          )}

          <div className="flex gap-3">
            <Button onClick={reset}>Try again</Button>
            <Button variant="outline" onClick={() => (window.location.href = "/")}>
              Go home
            </Button>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
