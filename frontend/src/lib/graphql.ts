import { authStore, type Tokens } from "./auth-store";
import { connection, NetworkError } from "./connection";
import { diagGqlTiming } from "./diag";
import { getPerfHeaders } from "./perf";
import { getRuntimeConfig } from "./runtime-config";
import { graphqlUrl } from "./api-url";

/** Full developer detail attached by the API when Debug Mode is ON. */
export interface DebugDetail {
  originalMessage?: string;
  exception?: string;
  stack?: string[];
  path?: unknown;
}

export class GraphQLError extends Error {
  code: string;
  traceId?: string;
  details?: unknown;
  debug?: DebugDetail;
  constructor(
    message: string,
    code: string,
    traceId?: string,
    details?: unknown,
    debug?: DebugDetail,
  ) {
    super(message);
    this.name = "GraphQLError";
    this.code = code;
    this.traceId = traceId;
    this.details = details;
    this.debug = debug;
  }
}

/** "mutation Login($x: Y!){...}" -> "Login"; falls back to first field. */
function operationName(query: string): string {
  const named = /^\s*(?:query|mutation|subscription)\s+([A-Za-z0-9_]+)/.exec(
    query,
  );
  if (named) return named[1];
  const field = /\{\s*([A-Za-z0-9_]+)/.exec(query);
  return field?.[1] ?? "anonymous";
}

interface RequestOptions {
  auth?: boolean; // attach access token
  retry?: boolean; // internal: prevent infinite refresh loop
}

/**
 * Hard ceiling on a single request.
 *
 * Without it, a backend that accepts the connection and then stops responding
 * (the classic half-dead process, or a query stuck on a lock) leaves the
 * request pending forever — the spinner never resolves, the error boundary
 * never fires, and the user stares at a loading state with no way out. A
 * request that hangs is worse than a request that fails, because failure is
 * something the UI can act on. §6: timeouts on every downstream dependency.
 */
const REQUEST_TIMEOUT_MS = 20_000;

/**
 * Tells the API which zone this browser's wall clock is in, so a naive
 * "2026-09-25 15:00" from a date picker is stored as the right UTC instant.
 * Browser-only: during SSR `Intl` reports the SERVER's zone, which says nothing
 * about the user. Never throws — a missing header just means legacy parsing.
 */
function browserTimeZoneHeader(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz ? { "x-cs-tz": tz } : {};
  } catch {
    return {};
  }
}

async function raw<T>(
  query: string,
  variables: Record<string, unknown>,
  token: string | null,
): Promise<{
  data?: T;
  errors?: Array<{ message: string; extensions?: Record<string, unknown> }>;
  extensions?: { diagnostics?: { operation?: string; serverMs?: number } };
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(graphqlUrl(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        // Perf correlation (x-cs-nav / x-cs-page): lets the backend attribute
        // this operation to the page & navigation that triggered it.
        // perf.ts is a client module: calling it during SSR throws, which used
        // to surface as "Unable to reach the server" on every server-side query.
        ...(typeof window !== "undefined" ? getPerfHeaders() : {}),
        ...browserTimeZoneHeader(),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ query, variables }),
      signal: controller.signal,
    });

    // A 5xx/502 from a proxy has no GraphQL body — parsing it as JSON throws a
    // syntax error that would surface as gibberish. Treat any non-JSON answer
    // as "the server is not serving", which is what it means.
    if (!res.ok && res.status >= 500) {
      connection.reportUnreachable();
      throw new NetworkError(`Server responded ${res.status}`);
    }
    const json = (await res.json()) as Awaited<ReturnType<typeof raw<T>>>;
    connection.reportReachable();
    return json;
  } catch (e) {
    if (e instanceof NetworkError) throw e;
    // Server-side the browser never sees this, so say what really failed.
    if (typeof window === "undefined") {
      console.error("[gql] server-side request failed", graphqlUrl(), e, (e as { cause?: unknown })?.cause);
    }
    // fetch rejects for DNS/refused/CORS/offline/abort — none of which the
    // server ever saw.
    connection.reportUnreachable();
    throw new NetworkError(
      (e as Error)?.name === "AbortError"
        ? "The server took too long to respond"
        : "Unable to reach the server",
    );
  } finally {
    clearTimeout(timer);
  }
}

/** Execute a GraphQL operation. Throws GraphQLError with the API's { code, traceId }. */
export async function gql<T>(
  query: string,
  variables: Record<string, unknown> = {},
  options: RequestOptions = {},
): Promise<T> {
  const token = options.auth ? authStore.access : null;
  const startedAt = performance.now();
  const json = await raw<T>(query, variables, token);
  const clientMs = performance.now() - startedAt;
  const serverMs = json.extensions?.diagnostics?.serverMs;

  if (json.errors?.length) {
    const err = json.errors[0];
    const code = (err.extensions?.code as string) ?? "INTERNAL";
    const traceId = err.extensions?.traceId as string | undefined;

    // One transparent refresh attempt on expired access token.
    if (
      options.auth &&
      !options.retry &&
      (code === "TOKEN_EXPIRED" || code === "UNAUTHENTICATED") &&
      authStore.refresh
    ) {
      const refreshed = await tryRefresh();
      if (refreshed)
        return gql<T>(query, variables, { ...options, retry: true });
    }

    if (typeof window !== "undefined") diagGqlTiming(operationName(query), clientMs, serverMs, code);
    // Debug Mode: even when the UI renders a friendly alert, the full
    // developer detail from the API lands in the console.
    if (getRuntimeConfig().debugMode && err.extensions?.debug) {
      console.error(
        `[CS·debug] ${operationName(query)} failed:`,
        err.extensions.debug,
      );
    }
    throw new GraphQLError(
      err.message,
      code,
      traceId,
      err.extensions?.details,
      err.extensions?.debug as DebugDetail | undefined,
    );
  }

  if (typeof window !== "undefined") diagGqlTiming(operationName(query), clientMs, serverMs);
  return json.data as T;
}

const REFRESH_MUTATION = `
  mutation Refresh($input: RefreshInput!) {
    refreshToken(input: $input) { accessToken refreshToken accessExpiresIn refreshExpiresAt }
  }`;

/**
 * In-flight refresh, shared by every caller (single-flight).
 *
 * Refresh tokens ROTATE: the API revokes the old session and issues a new one.
 * So two concurrent refreshes with the same token are not idempotent — the
 * first wins, the second presents an already-revoked token and gets
 * SESSION_INVALID. The dashboard fires several authed queries in parallel, so
 * every time the 15m access token lapsed mid-flight, the losers of that race
 * wiped the session and bounced the user to /login with a perfectly valid
 * 30-day refresh token still on the server. That was the "I have to log in
 * again every day" symptom — not an expiry at all, a race.
 *
 * Deduping here means one rotation per lapse, no matter how many requests
 * discover the expiry at the same moment. (Same single-flight reasoning as
 * CacheService.getOrLoad on the backend — a hot miss must not stampede.)
 */
let refreshInFlight: Promise<boolean> | null = null;

function tryRefresh(): Promise<boolean> {
  refreshInFlight ??= refreshAcrossTabs().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

/**
 * The single-flight above is per TAB, but every tab shares one localStorage and
 * so one refresh token. Without this, two tabs whose access tokens lapse
 * together both rotate the same token; the loser got SESSION_INVALID and its
 * `authStore.clear()` wiped the tokens the winner had just saved, logging out
 * every tab ("Authentication required", a few times a week on production).
 *
 * A Web Lock serialises refresh across tabs; inside it, if another tab already
 * rotated while we waited, we just use its tokens.
 */
async function refreshAcrossTabs(): Promise<boolean> {
  const startedWith = authStore.refresh;
  if (!startedWith) return false;
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks) return doRefresh(startedWith);
  // Bounded wait: Chrome freezes background tabs, and a frozen tab holding the
  // lock would otherwise stall every other tab forever, with no request and no
  // error to show for it. On timeout we refresh without the lock; the server's
  // rotation grace window makes that race harmless.
  try {
    return await locks.request(
      "cs-auth-refresh",
      { signal: AbortSignal.timeout(LOCK_WAIT_MS) },
      async () => {
        const current = authStore.refresh;
        if (!current) return false;
        if (current !== startedWith) return true; // another tab already rotated
        return doRefresh(current);
      },
    );
  } catch {
    const current = authStore.refresh;
    if (!current) return false;
    if (current !== startedWith) return true;
    return doRefresh(current);
  }
}

const LOCK_WAIT_MS = 5_000;

async function doRefresh(refreshToken: string): Promise<boolean> {
  let json: Awaited<ReturnType<typeof raw<{ refreshToken: Tokens }>>>;
  try {
    json = await raw<{ refreshToken: Tokens }>(
      REFRESH_MUTATION,
      { input: { refreshToken } },
      null,
    );
  } catch {
    // Network/transport failure — the session may well still be valid, so keep
    // the tokens and let the caller surface the error. Clearing here would log
    // the user out over a flaky connection or a backend restart.
    return false;
  }

  if (json.data?.refreshToken) {
    authStore.set(json.data.refreshToken);
    return true;
  }

  // The server answered and rejected the token. Only a definitive verdict on
  // the session itself justifies destroying it locally.
  const code = json.errors?.[0]?.extensions?.code;
  if (code === "SESSION_INVALID" || code === "UNAUTHENTICATED") {
    // Another tab (no Web Locks) may have rotated meanwhile: its tokens are
    // good, so use them instead of destroying them.
    if (authStore.refresh && authStore.refresh !== refreshToken) return true;
    authStore.clear();
  }
  return false;
}
