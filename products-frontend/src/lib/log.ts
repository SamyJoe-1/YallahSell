/**
 * Storefront fault reporting — links this app into the platform's logging
 * system without changing anything a visitor sees.
 *
 * WHY TWO TIERS, AND WHY THE LOCAL ONE IS PRIMARY
 * ------------------------------------------------
 * The failure this module exists to report is almost always "the backend is
 * unreachable". Forwarding that report TO the backend is therefore circular:
 * the one moment we most need the log is the one moment the remote sink is
 * gone. So:
 *
 *   Tier 1 (always, synchronous, cannot fail): console.error on the Next
 *          server. Lands in the process log — terminal in dev, PM2/journald/
 *          container log in production. This tier works when nothing else does.
 *   Tier 2 (best effort, fire-and-forget): forward to the backend's
 *          `recordClientError` ingest so it appears in the admin logs
 *          dashboard alongside every other section.
 *
 * Tier 2 failing is EXPECTED, not exceptional, and is swallowed in silence —
 * logging about failing to log is how you fill a disk during an outage.
 *
 * WHERE THESE LAND IN THE DASHBOARD
 * ----------------------------------
 * `recordClientError` force-writes `section: 'frontend'` on purpose (a public
 * ingest must never be able to write into a server-owned bucket and pollute
 * data an operator trusts). So storefront faults appear under **Frontend**,
 * not Products & catalog — filter by the `route` field (`/all-products`, …)
 * or by `source` (`products-frontend:*`) to isolate them. That security
 * property is worth more than the nicer bucket name.
 *
 * NEVER THROWS. NEVER BLOCKS A RENDER. A logger that can break the page it is
 * reporting on is a bigger outage than the one it was written to catch.
 */
import { graphqlUrl } from "./site";

export interface FaultReport {
  /** Stable machine code, e.g. "CATALOG_PRODUCTS_UNAVAILABLE". */
  code: string;
  message: string;
  /** Path the visitor was on, e.g. "/all-products". */
  route?: string;
  /** Which call failed — "products-frontend:products". */
  source?: string;
}

/** Forwarding must never hold a response open. */
const FORWARD_TIMEOUT_MS = 2000;

/**
 * Local suppression window per (code, route).
 *
 * The backend ingest is IP rate-limited, and every report from this app
 * arrives from ONE server IP. During an outage every visitor's render fails,
 * so an unthrottled forward would burn the whole allowance in a second and get
 * the app blocked — losing the reports that matter. Collapsing repeats to one
 * per minute keeps the signal ("catalog is down, since HH:MM") while staying
 * far inside the limit. Tier 1 is never suppressed: the process log keeps
 * every occurrence, which is where you count blast radius.
 */
const FORWARD_DEDUPE_MS = 60_000;
const lastForwarded = new Map<string, number>();

/** Bounded: a dedupe map that grows without limit is itself a leak. */
const MAX_DEDUPE_KEYS = 500;

function shouldForward(key: string): boolean {
  const now = Date.now();
  const last = lastForwarded.get(key);
  if (last !== undefined && now - last < FORWARD_DEDUPE_MS) return false;

  if (lastForwarded.size >= MAX_DEDUPE_KEYS) {
    for (const [k, t] of lastForwarded) {
      if (now - t >= FORWARD_DEDUPE_MS) lastForwarded.delete(k);
    }
    if (lastForwarded.size >= MAX_DEDUPE_KEYS) lastForwarded.clear();
  }
  lastForwarded.set(key, now);
  return true;
}

const RECORD_MUTATION = `
  mutation RecordClientError($input: RecordClientErrorInput!) {
    recordClientError(input: $input)
  }
`;

/**
 * Report a storefront fault. Fire-and-forget by design — callers do not await
 * it and it resolves to void even when everything downstream is broken.
 */
export function reportFault(report: FaultReport): void {
  const { code, message, route, source } = report;

  // ── Tier 1: unconditional, local, cannot fail ──────────────────────────────
  console.error(
    `[storefront] ${code}${route ? ` route=${route}` : ""}` +
      `${source ? ` source=${source}` : ""} :: ${message}`,
  );

  // ── Tier 2: best effort ────────────────────────────────────────────────────
  if (!shouldForward(`${code}|${route ?? ""}`)) return;

  void forward({ code, message, route, source });
}

async function forward(report: FaultReport): Promise<void> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FORWARD_TIMEOUT_MS);
    try {
      await fetch(graphqlUrl(), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          query: RECORD_MUTATION,
          variables: {
            input: {
              code: report.code.slice(0, 64),
              message: report.message.slice(0, 500),
              route: report.route?.slice(0, 300),
              source: (report.source ?? "products-frontend").slice(0, 64),
              level: "error",
            },
          },
        }),
        // A log write is never cacheable, and must not participate in the ISR
        // machinery it is frequently reporting the failure of.
        cache: "no-store",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Expected during an outage. Tier 1 already has the record; adding noise
    // here would bury it.
  }
}
