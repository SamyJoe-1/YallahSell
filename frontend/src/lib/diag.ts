"use client";

/**
 * Diagnostics Mode console — performance & status telemetry, gated by the
 * super-admin `diagnostics_mode` flag. When the flag is OFF every function
 * here is a no-op, so the browser console stays completely clean.
 *
 * Prints:  per-GraphQL-operation timings (client + server ms), access/refresh
 * token time remaining (once a minute and after auth changes), and any
 * uncaught JS error / unhandled promise rejection.
 */
import {
  ensureRuntimeConfigPolling,
  getRuntimeConfig,
  onRuntimeConfigChange,
} from "./runtime-config";
import { authStore } from "./auth-store";

const TAG = "%cCS·diag";
const TAG_STYLE =
  "background:#6d28d9;color:#fff;padding:1px 6px;border-radius:4px;font-weight:600";

export function diagEnabled(): boolean {
  return getRuntimeConfig().diagnosticsMode;
}

export function diagLog(scope: string, message: string, data?: unknown): void {
  if (!diagEnabled()) return;
  if (data !== undefined) {
    console.log(TAG, TAG_STYLE, `[${scope}] ${message}`, data);
  } else {
    console.log(TAG, TAG_STYLE, `[${scope}] ${message}`);
  }
}

export function diagError(scope: string, message: string, data?: unknown): void {
  if (!diagEnabled()) return;
  console.error(TAG, TAG_STYLE, `[${scope}] ${message}`, data ?? "");
}

/** Per-operation GraphQL timing (called by the GraphQL client). */
export function diagGqlTiming(
  operation: string,
  clientMs: number,
  serverMs?: number,
  errorCode?: string,
): void {
  if (!diagEnabled()) return;
  const server = serverMs !== undefined ? ` · server ${serverMs}ms` : "";
  const status = errorCode ? ` · ERROR ${errorCode}` : "";
  const fn = errorCode ? console.warn : console.log;
  fn(TAG, TAG_STYLE, `[gql] ${operation} · ${Math.round(clientMs)}ms${server}${status}`);
}

function fmtRemaining(ms: number): string {
  if (ms <= 0) return "EXPIRED";
  const s = Math.floor(ms / 1000);
  if (s < 90) return `${s}s`;
  if (s < 5400) return `${Math.floor(s / 60)}m ${s % 60}s`;
  if (s < 172800) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
}

/** Log how long the access JWT and refresh token remain valid. */
export function diagTokenStatus(): void {
  if (!diagEnabled()) return;
  const access = authStore.access;
  if (!access) {
    diagLog("auth", "no active session");
    return;
  }
  let accessInfo = "unreadable";
  try {
    const payload = JSON.parse(atob(access.split(".")[1])) as { exp?: number };
    if (payload.exp) accessInfo = fmtRemaining(payload.exp * 1000 - Date.now());
  } catch {
    /* keep "unreadable" */
  }
  const refreshExp = authStore.refreshExpiresAt;
  const refreshInfo = refreshExp
    ? fmtRemaining(new Date(refreshExp).getTime() - Date.now())
    : "unknown";
  diagLog("auth", `access token: ${accessInfo} left · refresh token: ${refreshInfo} left`);
}

let booted = false;
let tokenTimer: ReturnType<typeof setInterval> | null = null;

function onWindowError(event: ErrorEvent): void {
  diagError("js", `${event.message} (${event.filename}:${event.lineno}:${event.colno})`, event.error);
}
function onUnhandledRejection(event: PromiseRejectionEvent): void {
  diagError("js", "Unhandled promise rejection", event.reason);
}

function applyMode(on: boolean): void {
  if (on) {
    window.addEventListener("error", onWindowError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);
    if (!tokenTimer) {
      tokenTimer = setInterval(diagTokenStatus, 60_000);
    }
    diagLog("core", "Diagnostics Mode is ON — performance & status telemetry active");
    diagTokenStatus();
  } else {
    window.removeEventListener("error", onWindowError);
    window.removeEventListener("unhandledrejection", onUnhandledRejection);
    if (tokenTimer) {
      clearInterval(tokenTimer);
      tokenTimer = null;
    }
  }
}

/** Boot once per tab (idempotent). Called from the root layout client shim. */
export function initDiagnostics(): void {
  if (booted || typeof window === "undefined") return;
  booted = true;
  ensureRuntimeConfigPolling();
  onRuntimeConfigChange((c) => applyMode(c.diagnosticsMode));
  if (diagEnabled()) applyMode(true);
}
