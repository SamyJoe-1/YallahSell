"use client";

import * as React from "react";
import { Monitor, Smartphone, X } from "lucide-react";
import { cn } from "@/lib/cn";
import type { MessageKey } from "@/lib/i18n";
import type {
  StorePreviewDoc,
  LandingEditorSku,
  LandingImage,
  LandingLocale,
  LandingSeed,
  LandingTemplate,
} from "@/lib/api/landing";
import { textToHtml, type LandingContentState } from "@/components/landing/ContentEditor";

/** The storefront origin that serves `/lp/preview` (same as the store editor's). */
export const PREVIEW_ORIGIN = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_PRODUCTS_URL ?? "http://localhost:3001").origin;
  } catch {
    return "http://localhost:3001";
  }
})();

const GULF_CODES = ["+966", "+971", "+965", "+973", "+968", "+974"];

export interface PreviewInput {
  template: LandingTemplate;
  locale: LandingLocale;
  seed: LandingSeed;
  slug: string;
  title: string;
  badge: string;
  brandName: string;
  brandMark: string;
  images: LandingImage[];
  skus: LandingEditorSku[];
  content: LandingContentState;
  whatsapp?: string | null;
}

/** The public `LandingPage` document, built from the editor's UNSAVED state. */
export function composePreview(i: PreviewInput): Record<string, unknown> {
  const cur = i.seed.currencyCode;
  const sym = i.seed.currencySymbol ?? null;
  const money = (amount: string) => ({ amount, currencyCode: cur, currencySymbol: sym });
  const c = i.content;
  return {
    id: "preview",
    slug: i.slug || "preview",
    template: i.template,
    locale: i.locale,
    merchantName: i.brandName,
    merchantMark: i.brandMark,
    theme: c.theme,
    title: i.title,
    badge: i.badge.trim() || null,
    images: i.images
      .filter((x) => x.url)
      .map((x) => ({ url: x.url, alt: x.alt || i.title, width: x.width || 800, height: x.height || 800, blurDataURL: null })),
    varieties: i.seed.varieties,
    skus: i.skus.map((s) => ({
      id: s.skuId,
      code: s.code,
      varietyKey: s.varietyKey,
      selection: s.varietyKey
        ? s.varietyKey.split("|").map((p) => {
            const [key, ...v] = p.split(":");
            return { key, value: v.join(":") };
          })
        : [],
      price: money(s.price || "0"),
      compareAtPrice: s.compareAtPrice?.trim() ? money(s.compareAtPrice.trim()) : null,
      inStock: s.inStock,
      imageIndex: s.imageIndex ?? null,
    })),
    trust: c.trust,
    payments: c.payments,
    cities: ["—"],
    phoneCodes: GULF_CODES,
    defaultPhoneCode: GULF_CODES[0],
    reviews: c.reviews.items.length && c.reviews.score.trim() ? c.reviews : null,
    details: c.details,
    editorial: i.template === "editorial" ? c.editorial : null,
    footerHtml: textToHtml(c.footerText),
    offerEndsAt: c.offerEndsAt ? new Date(c.offerEndsAt).toISOString() : null,
    freeShipping: c.freeShipping,
    flags: c.flags,
    copy: Object.keys(c.copy).length ? c.copy : null,
    pixels: [],
    offers: c.offers
      .filter((o) => Number(o.qty) > 1 && Number(o.total) > 0)
      .map((o) => ({ qty: Number(o.qty), total: o.total.trim(), label: o.label.trim() || null })),
    whatsapp: i.whatsapp ?? null,
    thankYouMessage: c.thankYouMessage || null,
    store: null,
  };
}

/**
 * The live preview: the REAL public page (`<storefront>/lp/preview`), drawn
 * from the editor's unsaved state and re-posted on every change. Nothing is
 * saved by looking.
 */
export function LandingPreviewDialog({
  t,
  input,
  onClose,
  storeDoc,
}: {
  t: (k: MessageKey) => string;
  input: PreviewInput;
  onClose: () => void;
  /** Set when the store is NOT in landing-page mode: draw the product as the
   *  store's own product page (the store header/footer + buy box). */
  storeDoc?: StorePreviewDoc | null;
}) {
  const storeMode = storeDoc !== undefined;
  const readyType = storeMode ? "st-preview-product-ready" : "lp-preview-ready";
  const frame = React.useRef<HTMLIFrameElement | null>(null);
  const ready = React.useRef(false);
  const [device, setDevice] = React.useState<"phone" | "desktop">(storeMode ? "desktop" : "phone");
  const doc = React.useMemo(() => composePreview(input), [input]);
  const docRef = React.useRef(doc);
  docRef.current = doc;

  const post = React.useCallback((): void => {
    const w = frame.current?.contentWindow;
    if (!w || !ready.current) return;
    if (storeMode) {
      if (storeDoc) w.postMessage({ type: "st-preview-product", store: storeDoc, page: docRef.current }, PREVIEW_ORIGIN);
    } else {
      w.postMessage({ type: "lp-preview", page: docRef.current }, PREVIEW_ORIGIN);
    }
  }, [storeMode, storeDoc]);

  React.useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== PREVIEW_ORIGIN || e.source !== frame.current?.contentWindow) return;
      if ((e.data as { type?: string } | null)?.type === readyType) {
        ready.current = true;
        post();
      }
    };
    window.addEventListener("message", onMsg);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("message", onMsg);
      window.removeEventListener("keydown", onKey);
    };
  }, [post, onClose, readyType]);

  React.useEffect(() => {
    const id = requestAnimationFrame(post);
    return () => cancelAnimationFrame(id);
  }, [doc, post]);

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-black/70 p-3 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="mx-auto mb-2 flex w-full max-w-5xl items-center justify-between gap-2 text-white">
        <h2 className="text-sm font-semibold">{t("lp.act.preview")}</h2>
        <div className="flex items-center gap-1.5">
          {(["phone", "desktop"] as const).map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={device === d}
              onClick={() => setDevice(d)}
              className={cn(
                "grid h-8 w-8 place-items-center rounded-md border border-white/30",
                device === d ? "bg-white text-black" : "hover:bg-white/15",
              )}
              aria-label={d}
            >
              {d === "phone" ? <Smartphone className="h-4 w-4" /> : <Monitor className="h-4 w-4" />}
            </button>
          ))}
          <button
            type="button"
            onClick={onClose}
            aria-label={t("act.cancel")}
            className="grid h-8 w-8 place-items-center rounded-md border border-white/30 hover:bg-white/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div
        className="mx-auto min-h-0 w-full flex-1 overflow-hidden rounded-xl bg-white shadow-2xl"
        style={{ maxWidth: device === "phone" ? 420 : 1200 }}
      >
        <iframe
          ref={frame}
          title={t("lp.act.preview")}
          src={`${PREVIEW_ORIGIN}${storeMode ? "/s/preview/product" : "/lp/preview"}`}
          className="h-full w-full border-0"
        />
      </div>
    </div>
  );
}
