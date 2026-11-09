"use client";

import * as React from "react";
import type { Store } from "@/lib/store";
import type { LandingPage } from "@/lib/landing";
import { StoreFrame } from "./StoreFrame";
import { ProductView } from "./StorePageClient";
import { sanitizeLandingHtml } from "@/components/landing/StaticBlocks";

/**
 * The dashboard product editor's preview for a store that is NOT in
 * landing-page mode: the product drawn as the STORE's own product page (store
 * header and footer, gallery + buy box, description), with the very components
 * the live store uses.
 *
 * Messages (window.postMessage):
 *   in   { type: "st-preview-product", store, page }
 *   out  { type: "st-preview-product-ready" }
 *
 * TRUST: same rule as `StorePreview` — accepted only from the window that
 * frames this page and an allow-listed origin (the dashboard's).
 *
 * A picture, not a session: links, forms and the add-to-cart / buy buttons are
 * inert, so looking can never touch a real cart or place an order.
 */
export function StoreProductPreview({ allowedOrigins }: { allowedOrigins: string[] }) {
  const [doc, setDoc] = React.useState<{ store: Store; page: LandingPage } | null>(null);
  const root = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (window.parent === window) return;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window.parent || !allowedOrigins.includes(e.origin)) return;
      const d = e.data as { type?: string; store?: Store; page?: LandingPage } | null;
      if (d?.type === "st-preview-product" && d.store && d.page) {
        setDoc({
          store: { ...d.store, base: `/s/${d.store.slug}`, landingMode: false },
          page: { ...d.page, pixels: [], store: null },
        });
      }
    };
    window.addEventListener("message", onMessage);
    window.parent.postMessage({ type: "st-preview-product-ready" }, "*");
    return () => window.removeEventListener("message", onMessage);
  }, [allowedOrigins]);

  React.useEffect(() => {
    const el = root.current;
    if (!el) return;
    const stop = (e: Event) => {
      const t = e.target as HTMLElement | null;
      // Gallery thumbs, variety chips and quantity steppers still work — they
      // are how the seller sees every state. Navigation and buying do not.
      if (e.type === "submit" || t?.closest("a[href], .st-btn, [type=submit]")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    el.addEventListener("click", stop, true);
    el.addEventListener("submit", stop, true);
    return () => {
      el.removeEventListener("click", stop, true);
      el.removeEventListener("submit", stop, true);
    };
  }, [doc]);

  if (!doc) return <div className="grid min-h-dvh place-items-center text-sm opacity-60">…</div>;
  const { store, page } = doc;
  const country = store.products?.[0]?.countryCode ?? "";
  return (
    <div ref={root}>
      <StoreFrame store={store} preview>
        <div className="st-wrap st-section-tight">
          <ProductView page={page} countryCode={country} />
        </div>
        <section className="st-wrap st-section st-tabs">
          <div id="desc" className="st-desc">
            {page.details.length ? (
              page.details.map((d) => (
                <div key={d.title} className="st-desc-block">
                  <h2>{d.title}</h2>
                  <div dangerouslySetInnerHTML={{ __html: sanitizeLandingHtml(d.html) }} />
                </div>
              ))
            ) : (
              <p>{page.title}</p>
            )}
          </div>
        </section>
      </StoreFrame>
    </div>
  );
}
