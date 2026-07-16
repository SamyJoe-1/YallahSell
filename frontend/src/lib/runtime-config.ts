"use client";

/**
 * Client snapshot of the super-admin managed platform flags (clientConfig
 * query). Fetched with a plain POST (no auth, no graphql.ts import — this
 * module sits below the GraphQL client in the dependency graph) and re-polled
 * so a flag flip reaches open tabs within a minute.
 */
export interface ClientRuntimeConfig {
  debugMode: boolean;
  diagnosticsMode: boolean;
  perfLogMode: boolean;
}

const GRAPHQL_URL =
  process.env.NEXT_PUBLIC_GRAPHQL_URL ?? "http://localhost:4000/graphql";
const POLL_MS = 60_000;

let config: ClientRuntimeConfig = {
  debugMode: false,
  diagnosticsMode: false,
  perfLogMode: false,
};
let pollTimer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<(c: ClientRuntimeConfig) => void>();

export function getRuntimeConfig(): ClientRuntimeConfig {
  return config;
}

export function setRuntimeConfig(next: ClientRuntimeConfig): void {
  if (
    next.debugMode === config.debugMode &&
    next.diagnosticsMode === config.diagnosticsMode &&
    next.perfLogMode === config.perfLogMode
  ) {
    return;
  }
  config = next;
  for (const cb of listeners) cb(config);
}

export function onRuntimeConfigChange(cb: (c: ClientRuntimeConfig) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export async function refreshRuntimeConfig(): Promise<ClientRuntimeConfig> {
  try {
    const res = await fetch(GRAPHQL_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: "query ClientConfig { clientConfig { debugMode diagnosticsMode perfLogMode } }",
      }),
    });
    const json = (await res.json()) as {
      data?: { clientConfig?: ClientRuntimeConfig };
    };
    if (json.data?.clientConfig) setRuntimeConfig(json.data.clientConfig);
  } catch {
    /* keep last known config; flags fail closed (both default false) */
  }
  return config;
}

/** Idempotent: first caller starts the background poll. */
export function ensureRuntimeConfigPolling(): void {
  if (typeof window === "undefined" || pollTimer) return;
  void refreshRuntimeConfig();
  pollTimer = setInterval(() => void refreshRuntimeConfig(), POLL_MS);
}
