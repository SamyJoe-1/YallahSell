"use client";

import * as React from "react";
import { fireLandingPurchase } from "./Pixels";
import type { LandingSku } from "@/lib/landing";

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

/**
 * Report an accepted order to the seller's ad pixels.
 *
 * HERE, beside the idempotency key, and for the same reason: it is the third
 * thing that must never be reimplemented slightly differently between
 * templates. A conversion counted twice, or counted on a submission the API
 * rejected, is a number the seller sets his ad budget by.
 *
 * ▲ THE TWO GUARDS ARE THE WHOLE POINT:
 *   • it runs only AFTER the API returned an order, never on submit;
 *   • it does nothing when `duplicate` is true — that response means this exact
 *     idempotency key had already produced the order, i.e. the customer's
 *     connection dropped and the form retried. One sale, one conversion.
 *
 * The VALUE is re-read from the SKU the page was served with, never from
 * anything the form holds: it is the same number the server priced the order
 * from, so the platform's reported revenue matches what will actually be
 * collected at the door.
 */
export function reportPurchase(
  result: { id: string; reference: string; duplicate: boolean },
  sku: LandingSku | undefined,
  quantity: number,
): void {
  if (result.duplicate || !sku) return;
  const unit = Number(sku.price.amount);
  if (!Number.isFinite(unit)) return;
  fireLandingPurchase({
    value: unit * quantity,
    currency: sku.price.currencyCode,
    // The human reference, not the row id: it is what the seller reads in his
    // Orders list when he reconciles a platform's report against a real sale.
    orderId: result.reference,
    contentId: sku.code,
    quantity,
  });
}
