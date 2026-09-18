"use client";

import * as React from "react";

/**
 * Client-side session storage. Access token is short-lived (15m); refresh token
 * rotates on every use. NOTE: for production these should move to httpOnly,
 * SameSite cookies set by the API to defend against XSS — tracked as a follow-up
 * once the auth slice is wired end-to-end.
 */
const ACCESS_KEY = "cs-access";
const REFRESH_KEY = "cs-refresh";
const REFRESH_EXP_KEY = "cs-refresh-exp";

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  accessExpiresIn?: string;
  refreshExpiresAt?: string | null;
}

export const authStore = {
  get access(): string | null {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(ACCESS_KEY);
  },
  get refresh(): string | null {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(REFRESH_KEY);
  },
  /** ISO timestamp of refresh-token expiry — used by the diagnostics console. */
  get refreshExpiresAt(): string | null {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(REFRESH_EXP_KEY);
  },
  set(tokens: Tokens) {
    localStorage.setItem(ACCESS_KEY, tokens.accessToken);
    localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
    if (tokens.refreshExpiresAt) {
      localStorage.setItem(REFRESH_EXP_KEY, tokens.refreshExpiresAt);
    }
  },
  clear() {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(REFRESH_EXP_KEY);
  },
  get isAuthenticated(): boolean {
    return !!this.access;
  },
};

/**
 * Guard for auth-only pages (login/register): if a session already exists,
 * bounce to the dashboard before the form ever renders.
 *
 * A token in storage is not proof of a live session — it only proves a
 * session existed at some point. Redirecting on that alone is what caused
 * the login↔dashboard infinite loop: dashboard's own guard calls `me()`, and
 * when the backend is unreachable it bounces back to /login, which then
 * bounced straight back to /dashboard without ever checking anything,
 * forever. So `verify` (pass the API's `me()`) is REQUIRED here: it confirms
 * the token still resolves to a real session before we leave the form. If
 * verification fails or times out, the stale token is cleared and the
 * form renders normally instead of redirecting.
 */
export function useRedirectIfAuthenticated(
  router: { replace: (href: string) => void },
  verify: () => Promise<unknown>,
) {
  React.useEffect(() => {
    if (!authStore.isAuthenticated) return;
    let cancelled = false;
    verify()
      .then(() => {
        if (!cancelled) router.replace("/dashboard");
      })
      .catch(() => {
        // Stale token or unreachable backend — drop it so this check (and
        // the dashboard guard) can't keep bouncing the user back and forth.
        if (!cancelled) authStore.clear();
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
