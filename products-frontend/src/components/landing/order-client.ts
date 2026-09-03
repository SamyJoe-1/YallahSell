"use client";

import * as React from "react";

/**
 * Shared, correctness-critical bits of order submission.
 *
 * Split out of `OrderForm` when the flyer template needed its own, much
 * smaller form. The two pieces below are exactly the ones that must never be
 * reimplemented slightly differently between templates: idempotency is a
 * financial-correctness property, and UTM capture feeds merchant attribution.
 * A second, subtly different copy of either is how one template ends up
 * double-charging or losing ad attribution while the other doesn't.
 */

/**
 * Idempotency key, minted ONCE per form instance and reused by every retry.
 *
 * The customer is on a phone, on a connection that may drop between the
 * request leaving and the response arriving. Without a stable key, one buyer
 * tapping twice becomes three orders and three confirmation calls. Minted
 * lazily on first submit — never at render — so it can never differ between
 * the server's HTML and the client's.
 */
export function useIdempotencyKey(): () => string {
  const ref = React.useRef<string | null>(null);
  return React.useCallback(() => {
    if (!ref.current) {
      ref.current =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `lp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
    return ref.current;
  }, []);
}

const UTM_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "fbclid",
  "gclid",
];

/**
 * Ad attribution, read from the URL the ad dropped the customer on.
 *
 * Allow-listed and read-only: a public order endpoint should not accept
 * arbitrary key/values off a query string, so anything not on the list is
 * dropped rather than forwarded.
 */
export function readUtm(): Record<string, string> | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const out: Record<string, string> = {};
  for (const k of UTM_KEYS) {
    const v = params.get(k);
    if (v) out[k] = v.slice(0, 200);
  }
  return Object.keys(out).length ? out : null;
}
