import { connection } from "../connection";
import { gql } from "../graphql";

/**
 * Ships browser-side faults to the backend's classified log pipeline
 * (section `frontend`).
 *
 * EVERY RULE HERE EXISTS BECAUSE OF A WAY THIS GOES WRONG
 *
 * - It NEVER throws. A reporter that can fail while reporting a failure turns
 *   one broken widget into a broken page.
 * - It never reports while the connection is known down. The report would fail
 *   the same way the original call did, mark the connection down again, and —
 *   if anything reported *that* — loop. Outage-time errors are the server's to
 *   log; it is the one thing that definitely knows about its own outage.
 * - It de-duplicates. A render loop can throw the same error hundreds of times
 *   a second; sending each one would DDoS our own API from the user's browser.
 *   Identical (code + message + source) reports are sent once per minute.
 * - It is fire-and-forget. No caller ever awaits it, so reporting can never
 *   add latency to a recovery path.
 */
const DEDUPE_MS = 60_000;
const seen = new Map<string, number>();
const MAX_SEEN = 200;

const MUTATION = `
  mutation RecordClientError($input: RecordClientErrorInput!) {
    recordClientError(input: $input)
  }`;

export interface ClientErrorReport {
  /** Stable-ish machine code: RENDER_CRASH, CHUNK_LOAD_FAILED, API_ERROR… */
  code: string;
  message: string;
  /** Which island failed — "notifications", "orders-table", "dashboard-page". */
  source?: string;
  /** traceId of the API call that caused this, when there was one. */
  traceId?: string;
  stack?: string;
  level?: "error" | "warn";
}

export function reportClientError(report: ClientErrorReport): void {
  if (typeof window === "undefined") return;
  if (connection.state === "down") return;

  const key = `${report.code}|${report.message}|${report.source ?? ""}`;
  const now = Date.now();
  const last = seen.get(key);
  if (last && now - last < DEDUPE_MS) return;
  if (seen.size >= MAX_SEEN) {
    for (const [k, t] of seen) if (now - t >= DEDUPE_MS) seen.delete(k);
    if (seen.size >= MAX_SEEN) seen.clear();
  }
  seen.set(key, now);

  const input = {
    code: report.code.slice(0, 64),
    message: report.message.slice(0, 500),
    source: report.source?.slice(0, 64),
    route: window.location.pathname.slice(0, 300),
    traceId: report.traceId,
    level: report.level ?? "error",
    stack: report.stack
      ?.split("\n")
      .slice(0, 30)
      .map((l) => l.trim().slice(0, 300)),
  };

  void gql<{ recordClientError: string }>(MUTATION, { input }).catch(() => {
    // Deliberately empty: see the contract above.
  });
}

/**
 * Global net for faults no boundary can catch — errors thrown outside React's
 * render cycle (event handlers, timers, promise chains) and failed lazy chunk
 * loads after a deploy. Installed once from the root layout.
 *
 * Chunk-load failures are called out separately because they are the single
 * most common "the app is broken" report in any long-lived SPA: the user's tab
 * holds a build that no longer exists on the CDN. That is a reload, not a bug,
 * and it deserves its own code so it is filterable in the dashboard.
 */
let installed = false;

export function installGlobalErrorReporting(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;

  window.addEventListener("error", (event) => {
    const message = event.message ?? "Unknown error";
    const isChunk = /Loading chunk|ChunkLoadError|dynamically imported module/i.test(
      message,
    );
    reportClientError({
      code: isChunk ? "CHUNK_LOAD_FAILED" : "WINDOW_ERROR",
      message,
      source: event.filename?.split("/").pop(),
      stack: event.error instanceof Error ? event.error.stack : undefined,
    });
  });

  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason as unknown;
    reportClientError({
      code: "UNHANDLED_REJECTION",
      message:
        reason instanceof Error ? reason.message : String(reason).slice(0, 500),
      stack: reason instanceof Error ? reason.stack : undefined,
    });
  });
}
