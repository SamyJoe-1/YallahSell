import type { ProductOfferForm } from "./api/products";
import type { VarietyGroupDraft } from "./product-varieties";

/**
 * The product form's LOCAL draft — this browser's disk, and nowhere else.
 *
 * WHAT IT IS FOR: type one character, hit refresh by accident, get everything
 * back. Nothing here ever reaches the API. A product becomes a row in the
 * database when somebody presses a button, never because they typed.
 *
 * WHY IT IS NOT `useState` + `beforeunload`: an unload handler cannot be
 * relied on (it is skipped on a crash, a tab kill, and on mobile backgrounding,
 * which is exactly when the work is worth the most). Writing on a debounce
 * means the worst case is losing the last ~400ms, not the last hour.
 *
 * EVERY ENTRY POINT IS DEFENSIVE. `localStorage` is not a guaranteed API: it
 * throws on access in some privacy modes, throws `QuotaExceededError` when
 * full, and can hold whatever a previous version of this app — or another tab,
 * or a browser extension — left behind. A draft is a convenience; it must never
 * be the reason the form fails to open. So every failure degrades to "no
 * draft", and a malformed blob is deleted rather than replayed into the form.
 */

export interface ProductDraft {
  /**
   * Schema version. Bump it whenever the fields below change shape: a draft
   * written by an older build is restored into a form that no longer has the
   * same state, which is a crash on someone's unsaved work. A mismatch is
   * dropped silently instead.
   */
  v: 2;
  /** ISO timestamp. Compared against the row's `updatedAt` on edit. */
  savedAt: string;
  step: number;
  title: { ar: string; en: string; ru: string };
  description: { ar: string; en: string; ru: string };
  slug: string;
  slugTouched: boolean;
  categoryId: string;
  /**
   * `products.badge` — one of `PRODUCT_BADGES`, or "" for none. Added after the
   * v2 bump without a new version: an older draft simply lacks the key, and the
   * form reads a missing badge as "" (no badge), which is the safe default —
   * nothing to crash on, nothing lost.
   */
  badge: string;
  /** Sale type (012). Added in draft v2 — hence the version bump above. */
  isDropshipping: boolean;
  isWholesale: boolean;
  thumbnail: string;
  images: string[];
  groups: VarietyGroupDraft[];
  offers: ProductOfferForm[];
  keywords: string[];
  /**
   * Trader IDs assigned to this product. Added after v2 — an older draft
   * simply lacks the key, and the form reads a missing value as [] (no
   * traders), which is the safe default.
   */
  traderIds: number[];
}

export const DRAFT_VERSION = 2;

/** `product-draft:new` while creating, `product-draft:<id>` while editing. */
export function draftKeyFor(productId?: number): string {
  return productId ? `product-draft:${productId}` : "product-draft:new";
}

/**
 * The draft for this key, or null.
 *
 * Returns null — never throws — for: no storage, no entry, unparseable JSON,
 * wrong version, or a shape that is not a draft. The last case matters more
 * than it looks: `JSON.parse` of `"null"`, `"7"` or `"[]"` all succeed, and
 * spreading any of them into the form's setters is a blank screen.
 */
export function readDraft(key: string): ProductDraft | null {
  if (typeof window === "undefined") return null;

  let raw: string | null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    // Storage access denied outright (Safari private mode, blocked cookies).
    return null;
  }
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isDraft(parsed)) {
      // Corrupt or written by an older build: remove it so the next load is
      // not another parse of the same bad blob.
      clearDraft(key);
      return null;
    }
    return parsed;
  } catch {
    clearDraft(key);
    return null;
  }
}

/**
 * Persist the draft.
 *
 * A write failure is deliberately silent. The two realistic causes are a full
 * quota and a storage-disabled browser, and neither is something the person
 * filling in this form can act on mid-sentence — an error toast on every
 * keystroke would be worse than the lost draft. The form itself is unaffected;
 * its state lives in React either way.
 */
export function writeDraft(key: string, draft: ProductDraft): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Quota or denied access — see above.
  }
}

export function clearDraft(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Nothing to do and nothing worth reporting.
  }
}

/**
 * Structural check, not a cast.
 *
 * Only the fields the form actually reads back are verified, and only for the
 * types whose absence would throw during restore (`.trim()` on a missing
 * string, `.map()` on a missing array). Anything deeper is the parsers'
 * job — `parseVarieties`/`hydrateOffer` are already tolerant of junk, because
 * they have to be for server data too.
 */
function isDraft(v: unknown): v is ProductDraft {
  if (typeof v !== "object" || v === null) return false;
  const d = v as Record<string, unknown>;
  return (
    d.v === DRAFT_VERSION &&
    typeof d.savedAt === "string" &&
    typeof d.step === "number" &&
    isLocalized(d.title) &&
    isLocalized(d.description) &&
    typeof d.slug === "string" &&
    typeof d.slugTouched === "boolean" &&
    typeof d.categoryId === "string" &&
    typeof d.thumbnail === "string" &&
    Array.isArray(d.images) &&
    Array.isArray(d.groups) &&
    Array.isArray(d.offers) &&
    Array.isArray(d.keywords)
  );
}

function isLocalized(v: unknown): boolean {
  if (typeof v !== "object" || v === null) return false;
  const t = v as Record<string, unknown>;
  return (
    typeof t.ar === "string" && typeof t.en === "string" && typeof t.ru === "string"
  );
}
