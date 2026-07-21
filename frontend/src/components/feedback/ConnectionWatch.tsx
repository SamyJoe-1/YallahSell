"use client";

import * as React from "react";
import { connection, type ConnectionState } from "@/lib/connection";
import { installGlobalErrorReporting } from "@/lib/api/report";

/**
 * ONE banner for "the backend is unreachable", plus the install point for the
 * global (non-React) error reporters.
 *
 * This is the visible half of lib/connection.ts. When the API is down, twelve
 * queries fail at once; without a single owner of that fact the user gets
 * twelve toasts and concludes the application exploded. Here they get one
 * calm strip that appears, counts up, and disappears by itself the moment a
 * request succeeds — which is the truth: the app is fine, the server is busy.
 *
 * Deliberate design choices:
 * - Non-modal and non-blocking. Everything already rendered stays usable;
 *   cached data on screen is still perfectly good data.
 * - No "Retry" button. There is nothing to retry globally — the banner clears
 *   itself when any request succeeds, and pollers are already retrying. A
 *   button that does nothing meaningful trains users to distrust buttons.
 * - Announced politely to screen readers, not assertively: it is a status
 *   change, not an interruption of the user's task.
 */
export function ConnectionWatch() {
  const [state, setState] = React.useState<ConnectionState>("up");
  const [seconds, setSeconds] = React.useState(0);

  React.useEffect(() => {
    installGlobalErrorReporting();
    return connection.subscribe(setState);
  }, []);

  React.useEffect(() => {
    if (state !== "down") {
      setSeconds(0);
      return;
    }
    const id = setInterval(() => {
      setSeconds(Math.round((Date.now() - connection.downSince) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [state]);

  if (state !== "down") return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="cs-toast fixed inset-x-0 top-0 z-[125] flex items-center justify-center gap-2.5 px-4 py-2 text-[12.5px] font-semibold text-white"
      style={{
        background:
          "linear-gradient(90deg, var(--color-warning), color-mix(in srgb, var(--color-warning) 70%, var(--color-danger)))",
        boxShadow: "0 4px 18px rgba(0,0,0,0.18)",
      }}
    >
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-70" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
      </span>
      <span>
        Connection lost — we’re trying to reconnect. Your dashboard still works
        with what’s already loaded.
      </span>
      {seconds > 4 && (
        <span className="font-mono text-[11px] opacity-80">{seconds}s</span>
      )}
    </div>
  );
}
