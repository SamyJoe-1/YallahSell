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
 * bounce to the dashboard before the form ever renders. Pure client-side
 * check (one localStorage read) — tokens aren't in a cookie yet, so there's
 * no way to do this server-side without the httpOnly-cookie migration noted
 * above.
 */
export function useRedirectIfAuthenticated(router: { replace: (href: string) => void }) {
  React.useEffect(() => {
    if (authStore.isAuthenticated) router.replace("/dashboard");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
