import { authStore } from "./auth-store";
import { diagGqlTiming } from "./diag";
import { getPerfHeaders } from "./perf";
import { getRuntimeConfig } from "./runtime-config";

const GRAPHQL_URL =
  process.env.NEXT_PUBLIC_GRAPHQL_URL ?? "http://localhost:4000/graphql";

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
  const named = /^\s*(?:query|mutation|subscription)\s+([A-Za-z0-9_]+)/.exec(query);
  if (named) return named[1];
  const field = /\{\s*([A-Za-z0-9_]+)/.exec(query);
  return field?.[1] ?? "anonymous";
}

interface RequestOptions {
  auth?: boolean; // attach access token
  retry?: boolean; // internal: prevent infinite refresh loop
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
  const res = await fetch(GRAPHQL_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      // Perf correlation (x-cs-nav / x-cs-page): lets the backend attribute
      // this operation to the page & navigation that triggered it.
      ...getPerfHeaders(),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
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
      if (refreshed) return gql<T>(query, variables, { ...options, retry: true });
    }

    diagGqlTiming(operationName(query), clientMs, serverMs, code);
    // Debug Mode: even when the UI renders a friendly alert, the full
    // developer detail from the API lands in the console.
    if (getRuntimeConfig().debugMode && err.extensions?.debug) {
      console.error(`[CS·debug] ${operationName(query)} failed:`, err.extensions.debug);
    }
    throw new GraphQLError(
      err.message,
      code,
      traceId,
      err.extensions?.details,
      err.extensions?.debug as DebugDetail | undefined,
    );
  }

  diagGqlTiming(operationName(query), clientMs, serverMs);
  return json.data as T;
}

const REFRESH_MUTATION = `
  mutation Refresh($input: RefreshInput!) {
    refreshToken(input: $input) { accessToken refreshToken accessExpiresIn refreshExpiresAt }
  }`;

async function tryRefresh(): Promise<boolean> {
  const refreshToken = authStore.refresh;
  if (!refreshToken) return false;
  try {
    const json = await raw<{
      refreshToken: {
        accessToken: string;
        refreshToken: string;
        accessExpiresIn: string;
        refreshExpiresAt?: string | null;
      };
    }>(REFRESH_MUTATION, { input: { refreshToken } }, null);
    if (json.data?.refreshToken) {
      authStore.set(json.data.refreshToken);
      return true;
    }
  } catch {
    /* fall through */
  }
  authStore.clear();
  return false;
}
