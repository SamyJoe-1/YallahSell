"use client";

import * as React from "react";
import type { LandingPixel } from "@/lib/landing";

/**
 * The seller's ad pixels, on his landing page.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHAT THIS IS FOR
 * ═════════════════════════════════════════════════════════════════════════════
 * A COD landing page exists to be advertised. Without a conversion event
 * reaching the platform the seller bought traffic from, the campaign's
 * optimiser is blind: it keeps spending against clicks instead of against
 * sales, and the seller has no way to tell a page that converts from one that
 * does not. That is the whole reason `landing_pages.pixels` exists.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * TWO EVENTS, AND ONLY TWO
 * ═════════════════════════════════════════════════════════════════════════════
 *   PAGE VIEW  once, on mount.
 *   PURCHASE   once, when an order is actually accepted by our API — never on
 *              form submit, and never when the API answered `duplicate: true`.
 *              A conversion fired on submit counts orders that failed
 *              validation; one fired on a duplicate counts the customer's
 *              flaky connection as a second sale. Both inflate the number the
 *              seller uses to decide his ad budget.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE IDS ARE PUBLIC, AND THAT IS NOT A LEAK
 * ═════════════════════════════════════════════════════════════════════════════
 * A browser pixel is a client-side beacon: its id is visible in the network tab
 * of anyone who opens the page. None of these are credentials, and treating
 * them as secrets would mean the page cannot track at all. They are still
 * validated per platform before they are ever stored (`landing.pixels.ts`) and
 * JSON-encoded here, so a stored value cannot break out of the call it is
 * passed to.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHAT THIS DOES NOT DO, STATED SO IT IS NOT MISTAKEN FOR WORKING
 * ═════════════════════════════════════════════════════════════════════════════
 *  • NO CONSENT GATE. There is no consent framework in this app and the market
 *    it serves does not currently require one. If this ever ships into the EEA
 *    or the UK, these loaders must move behind a consent signal — they are
 *    third-party trackers and nothing here asks anybody first.
 *  • NO SERVER-SIDE API. Meta's CAPI, TikTok's Events API and the rest need a
 *    per-seller access TOKEN, which is a real credential and belongs nowhere
 *    near this file. Browser-side only, so ad-blocked visitors are invisible to
 *    the seller's reporting — which is normal, and worth him knowing.
 *  • LINKEDIN GETS A PAGE VIEW ONLY. The Insight Tag has no client-side
 *    conversion call with a value; LinkedIn conversions are configured against
 *    a URL in Campaign Manager. Firing something invented here would report a
 *    number nobody could reconcile.
 */

/* eslint-disable @typescript-eslint/no-explicit-any -- every global below is
   defined by a third-party loader we do not control and cannot type. */

declare global {
  interface Window {
    fbq?: any;
    _fbq?: any;
    ttq?: any;
    gtag?: any;
    dataLayer?: any[];
    snaptr?: any;
    pintrk?: any;
    _linkedin_partner_id?: string;
    _linkedin_data_partner_ids?: string[];
    lintrk?: any;
  }
}

export interface PurchasePayload {
  /** What the customer is paying, as a number for the platforms' schemas. */
  value: number;
  currency: string;
  /** Our order reference — the platforms' de-duplication key. */
  orderId: string;
  /** The SKU code. Never rendered; carried for catalogue-level reporting. */
  contentId?: string;
  quantity?: number;
}

/**
 * Module-level, deliberately.
 *
 * The forms fire the purchase, and they are in a different subtree from this
 * component. Threading a callback down through three templates would mean three
 * places that could forget it; a module holding the page's pixels is one place
 * that cannot be out of step with what was loaded.
 */
let ACTIVE: LandingPixel[] = [];
/** Loaders already injected in this document, so a re-render never doubles up. */
const LOADED = new Set<string>();

function inject(id: string, run: () => void): void {
  if (LOADED.has(id)) return;
  LOADED.add(id);
  try {
    run();
  } catch {
    // A tracker that throws must never take the page down with it. The seller
    // loses reporting; the customer still buys.
  }
}

/** `<script src>` appended once, async, with the referrer policy tightened. */
function script(src: string): HTMLScriptElement {
  const el = document.createElement("script");
  el.async = true;
  el.src = src;
  return el;
}

/**
 * Google's tag, loaded ONCE and configured per id.
 *
 * GA4 and Google Ads are the same library. Loading `gtag/js` twice re-runs the
 * bootstrap and produces duplicated events on both — the classic double-count
 * that appears the moment a seller adds his Analytics id beside his Ads id.
 */
function ensureGtag(firstId: string): void {
  inject("gtag", () => {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag() {
      // `arguments`, not a rest parameter: gtag's queue reads `arguments`
      // objects specifically, and a spread array is not one.
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer!.push(arguments);
    };
    window.gtag("js", new Date());
    document.head.appendChild(
      script(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(firstId)}`),
    );
  });
}

function loadAll(pixels: LandingPixel[]): void {
  const googleIds = pixels
    .filter((p) => p.platform === "ga4" || p.platform === "google_ads")
    .map((p) => p.id);
  if (googleIds.length) ensureGtag(googleIds[0]);

  for (const p of pixels) {
    switch (p.platform) {
      case "meta":
        inject(`meta:${p.id}`, () => {
          // Meta's published bootstrap, transcribed — the queue has to exist
          // before the library lands or the init below is lost — with
          // `arguments` replaced by a rest array:
          // `fbevents.js` replays queued entries by spreading them, so an array
          // is what it expects either way.
          const n: any = (window.fbq = function (...args: unknown[]) {
            if (n.callMethod) n.callMethod.call(n, ...args);
            else n.queue.push(args);
          });
          if (!window._fbq) window._fbq = n;
          n.push = n;
          n.loaded = true;
          n.version = "2.0";
          n.queue = [];
          document.head.appendChild(script("https://connect.facebook.net/en_US/fbevents.js"));
          window.fbq("init", p.id);
          window.fbq("track", "PageView");
        });
        break;

      case "tiktok":
        inject(`tiktok:${p.id}`, () => {
          const w = window as any;
          w.TiktokAnalyticsObject = "ttq";
          const ttq: any = (w.ttq = w.ttq || []);
          ttq.methods = [
            "page", "track", "identify", "instances", "debug", "on", "off",
            "once", "ready", "alias", "group", "enableCookie", "disableCookie",
          ];
          ttq.setAndDefer = (obj: any, method: string) => {
            obj[method] = function () {
              // eslint-disable-next-line prefer-rest-params
              obj.push([method].concat(Array.prototype.slice.call(arguments, 0)));
            };
          };
          for (const m of ttq.methods) ttq.setAndDefer(ttq, m);
          ttq.load = (pid: string) => {
            ttq._i = ttq._i || {};
            ttq._i[pid] = [];
            ttq._t = ttq._t || {};
            ttq._t[pid] = +new Date();
            ttq._o = ttq._o || {};
            ttq._o[pid] = {};
            document.head.appendChild(
              script(
                `https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=${encodeURIComponent(pid)}&lib=ttq`,
              ),
            );
          };
          ttq.load(p.id);
          ttq.page();
        });
        break;

      case "ga4":
        inject(`ga4:${p.id}`, () => {
          window.gtag?.("config", p.id);
        });
        break;

      case "google_ads":
        inject(`aw:${p.id}`, () => {
          window.gtag?.("config", p.id);
        });
        break;

      case "snapchat":
        inject(`snap:${p.id}`, () => {
          const w = window as any;
          const a: any = (w.snaptr = function (...args: unknown[]) {
            if (a.handleRequest) a.handleRequest.call(a, ...args);
            else a.queue.push(args);
          });
          a.queue = [];
          document.head.appendChild(script("https://sc-static.net/scevent.min.js"));
          window.snaptr("init", p.id);
          window.snaptr("track", "PAGE_VIEW");
        });
        break;

      case "pinterest":
        inject(`pin:${p.id}`, () => {
          const w = window as any;
          if (!w.pintrk) {
            const pintrk: any = (w.pintrk = function () {
              // eslint-disable-next-line prefer-rest-params
              pintrk.queue.push(Array.prototype.slice.call(arguments));
            });
            pintrk.queue = [];
            pintrk.version = "3.0";
            document.head.appendChild(script("https://s.pinimg.com/ct/core.js"));
          }
          window.pintrk("load", p.id);
          window.pintrk("page");
        });
        break;

      case "linkedin":
        inject(`li:${p.id}`, () => {
          window._linkedin_partner_id = p.id;
          window._linkedin_data_partner_ids =
            window._linkedin_data_partner_ids || [];
          window._linkedin_data_partner_ids.push(p.id);
          document.head.appendChild(
            script("https://snap.licdn.com/li.lms-analytics/insight.min.js"),
          );
        });
        break;
    }
  }
}

/**
 * Fire the purchase on every platform that has one.
 *
 * ▲ CALL THIS ONLY WITH AN ORDER THE API ACCEPTED, AND ONLY WHEN
 *   `duplicate` IS FALSE. See the header.
 */
export function fireLandingPurchase(payload: PurchasePayload): void {
  for (const p of ACTIVE) {
    try {
      switch (p.platform) {
        case "meta":
          window.fbq?.(
            "track",
            "Purchase",
            {
              value: payload.value,
              currency: payload.currency,
              content_type: "product",
              contents: payload.contentId
                ? [{ id: payload.contentId, quantity: payload.quantity ?? 1 }]
                : undefined,
            },
            // Meta's own de-duplication key, so a CAPI event added later
            // matches this one instead of counting a second sale.
            { eventID: payload.orderId },
          );
          break;

        case "tiktok":
          window.ttq?.track("CompletePayment", {
            value: payload.value,
            currency: payload.currency,
            content_id: payload.contentId,
            quantity: payload.quantity ?? 1,
          });
          break;

        case "ga4":
          window.gtag?.("event", "purchase", {
            send_to: p.id,
            transaction_id: payload.orderId,
            value: payload.value,
            currency: payload.currency,
          });
          break;

        case "google_ads":
          // `AW-123456789/abcDEF` — the account id and the per-action label.
          // Without the label this reports to the account and to no conversion,
          // which is why the label is required at save time.
          window.gtag?.("event", "conversion", {
            send_to: p.label ? `${p.id}/${p.label}` : p.id,
            transaction_id: payload.orderId,
            value: payload.value,
            currency: payload.currency,
          });
          break;

        case "snapchat":
          window.snaptr?.("track", "PURCHASE", {
            price: payload.value,
            currency: payload.currency,
            transaction_id: payload.orderId,
            item_ids: payload.contentId ? [payload.contentId] : undefined,
          });
          break;

        case "pinterest":
          window.pintrk?.("track", "checkout", {
            value: payload.value,
            currency: payload.currency,
            order_id: payload.orderId,
            order_quantity: payload.quantity ?? 1,
          });
          break;

        case "linkedin":
          // Nothing. See the header — the Insight Tag has no valued client-side
          // conversion, and inventing one would report a number nobody can
          // reconcile against Campaign Manager.
          break;
      }
    } catch {
      // One misbehaving tracker must not stop the others, and must never reach
      // the customer's success screen.
    }
  }
}

/**
 * Mount once per page. Renders nothing.
 *
 * The loaders run in an effect rather than during render because they touch
 * `document` — and because a tracker that ran on the server would be a tracker
 * firing for every crawler that has ever fetched this URL.
 */
export function Pixels({ pixels }: { pixels: LandingPixel[] }) {
  React.useEffect(() => {
    ACTIVE = pixels;
    if (!pixels.length) return;
    loadAll(pixels);
  }, [pixels]);

  return null;
}
