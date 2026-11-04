"use client";

import * as React from "react";
import { deviceIdentity } from "@/lib/order-guard";
import { fireLandingPurchase } from "./Pixels";
import type { Money } from "@/lib/catalog";
import {
  captureLandingLead,
  type LandingOffer,
  type LandingPage,
  type LandingSku,
} from "@/lib/landing";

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
  result: { id: string; duplicate: boolean },
  sku: LandingSku | undefined,
  quantity: number,
  /** 083 — the line total as shown (a quantity offer is not unit × qty). */
  total?: Money,
): void {
  if (result.duplicate || !sku) return;
  const unit = Number(sku.price.amount);
  if (!Number.isFinite(unit)) return;
  const value = total ? Number(total.amount) : unit * quantity;
  fireLandingPurchase({
    value,
    currency: sku.price.currencyCode,
    // The order id: it is what the seller reads in his Orders list when he
    // reconciles a platform's report against a real sale.
    orderId: result.id,
    contentId: sku.code,
    quantity,
  });
}

/* ══════════════════════════════════════════════════════════════════════════
 * 083 — quantity offers, abandoned-checkout capture, thank-you hand-off
 * ══════════════════════════════════════════════════════════════════════════ */

/*
  Minor-unit arithmetic — `Money.amount` is a decimal string precisely so it is
  never float-multiplied (433.50 × 3 is 1300.4999… in binary floating point).
*/
function toMinor(amount: string): number {
  const neg = amount.trim().startsWith("-");
  const [i, f = ""] = amount.replace("-", "").split(".");
  const minor = Number(i) * 100 + Number((f + "00").slice(0, 2));
  return neg ? -minor : minor;
}
function fromMinor(n: number): string {
  const s = (Math.abs(n) / 100).toFixed(2);
  return n < 0 ? `-${s}` : s;
}

/**
 * What `qty` pieces cost on this page — the SAME rule the server prices the
 * order with (`landing.offers.ts → totalFor`): an exact rung wins, any other
 * quantity is unit × qty. Display only; the server never reads it.
 */
export function lineTotalFor(
  unit: Money | undefined,
  qty: number,
  offers: LandingOffer[],
): Money | undefined {
  if (!unit) return undefined;
  const rung = offers.find((o) => o.qty === qty);
  return { ...unit, amount: rung ? rung.total : fromMinor(toMinor(unit.amount) * qty) };
}

/** What a rung saves against buying singly, or null when it saves nothing. */
export function offerSaving(unit: Money, offer: LandingOffer): Money | null {
  const diff = toMinor(unit.amount) * offer.qty - toMinor(offer.total);
  return diff > 0 ? { ...unit, amount: fromMinor(diff) } : null;
}

/**
 * Abandoned-checkout capture, wired to the form's `onBlur` (React's bubbles).
 *
 * Fires once the phone has enough digits to call, and again only when what
 * would be sent CHANGED — so tabbing through fields costs a handful of tiny
 * beacons, not one per blur. Keyed by the form's idempotency key, which is what
 * lets the order this same form places close the lead server-side.
 */
export function useLeadCapture(
  page: LandingPage,
  keyFor: () => string,
  sku: LandingSku | undefined,
  qty: number,
): (e: React.FocusEvent<HTMLFormElement>) => void {
  const last = React.useRef("");
  return React.useCallback(
    (e: React.FocusEvent<HTMLFormElement>) => {
      const data = new FormData(e.currentTarget);
      const get = (k: string) => String(data.get(k) ?? "").trim();
      const phone = get("phone").replace(/\D/g, "");
      if (phone.length < 7 || phone.length > 15) return;
      const payload = {
        landingPageId: page.id,
        sessionKey: keyFor(),
        fullName: get("fullName") || undefined,
        phoneCode: get("phoneCode"),
        phone,
        city: get("city") || undefined,
        address: get("address") || undefined,
        skuCode: sku?.code,
        quantity: qty,
        utm: readUtm(),
      };
      const sig = JSON.stringify(payload);
      if (sig === last.current) return;
      last.current = sig;
      void deviceIdentity().then(({ deviceId }) => captureLandingLead({ ...payload, deviceId }));
    },
    [page.id, keyFor, sku?.code, qty],
  );
}

export interface ThanksSummary {
  orderId: string;
  title: string;
  qty: number;
  total: Money | null;
  name: string;
}

/** sessionStorage key the thank-you page reads its summary from. */
export function thanksKey(slug: string): string {
  return `lp-thanks:${slug}`;
}

/**
 * Hand an accepted order to `/lp/<slug>/thanks`.
 *
 * The summary travels in sessionStorage, NOT the URL and NOT an API lookup by
 * order id: an order id is a guessable number, and a public endpoint that
 * returns a name and an address for it would publish every customer's
 * delivery details. The thank-you page shows what this tab already knew.
 * A CLIENT-side navigation, so the purchase pixel the form just fired keeps
 * running instead of being cut off by a page unload.
 */
export function goToThanks(
  push: (href: string) => void,
  page: LandingPage,
  summary: ThanksSummary,
): void {
  try {
    sessionStorage.setItem(thanksKey(page.slug), JSON.stringify(summary));
  } catch {
    /* private mode — the page still renders its generic thanks */
  }
  push(`/lp/${page.slug}/thanks`);
}
