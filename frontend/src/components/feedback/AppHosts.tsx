"use client";

import { DiagnosticsBoot } from "@/components/dev/DiagnosticsBoot";
import { ConnectionWatch } from "@/components/feedback/ConnectionWatch";
import { NotifyHost } from "@/components/feedback/NotifyHost";

/**
 * Feedback surfaces live OUTSIDE the page tree on purpose: a toast fired while
 * a segment is erroring/unmounting still needs a host, and the "backend
 * unreachable" banner must survive the page that discovered it. Loaded through
 * `DeferredHosts` so public pages can postpone the chunk until after load.
 */
export default function AppHosts() {
  return (
    <>
      <DiagnosticsBoot />
      <ConnectionWatch />
      <NotifyHost />
    </>
  );
}
