"use client";

import * as React from "react";
import { initDiagnostics } from "@/lib/diag";
import { initPerfTelemetry } from "@/lib/perf";

/**
 * Zero-UI client shim mounted in the root layout: boots the runtime-config
 * poll and the Diagnostics Mode console (which stays silent unless the
 * super-admin flag is ON).
 */
export function DiagnosticsBoot() {
  React.useEffect(() => {
    initDiagnostics();
    initPerfTelemetry();
  }, []);
  return null;
}
