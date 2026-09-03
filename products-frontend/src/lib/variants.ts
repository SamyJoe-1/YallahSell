import type {
  CountryOffer,
  ProductSku,
  SkuSelection,
  VarietyGroup,
} from "./catalog";

/**
 * Combination resolution for the variety picker.
 *
 * Everything here runs on rows the page ALREADY HOLDS — one country's SKU list
 * is at most a few dozen rows and arrived in the product payload. There is no
 * request in this file, and there must never be one: "does red-XL exist?" is a
 * map lookup, not a round trip. That is the entire reason `variety_key` is
 * canonical and uniquely constrained in the database.
 */

/**
 * Canonical encoding — MUST match the backend's `variety_key`: keys sorted
 * alphabetically, `key:value` pairs joined with `|`, all lowercase.
 *
 * If these two ever disagree the picker silently stops matching any SKU, so the
 * rule is stated in both places and the format is deliberately trivial.
 */
export function canonicalKey(selection: Record<string, string>): string {
  const keys = Object.keys(selection).sort();
  if (keys.length === 0) return "";
  return keys.map((k) => `${k}:${selection[k]}`).join("|");
}

/**
 * The three fields this whole engine actually reads.
 *
 * `ProductSku` (the seller-facing catalogue row) satisfies it, and so does the
 * customer-facing `LandingSku`, which deliberately carries NONE of the
 * marketer economics — no trader price, no cost-to-door, no suggested range.
 * Widening to this shape is what lets the storefront picker and the COD
 * landing page share one combination resolver instead of growing a second,
 * subtly different copy of these rules.
 */
export interface VariantLike {
  varietyKey: string;
  selection: SkuSelection[];
  inStock: boolean;
}

export function selectionOf(sku: VariantLike): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of sku.selection) out[s.key] = s.value;
  return out;
}

export interface VariantIndex<T extends VariantLike = ProductSku> {
  /** varietyKey → SKU. The whole picker is lookups against this. */
  byKey: Map<string, T>;
  /** Same SKUs, with their selection pre-expanded (built once, not per render). */
  entries: { sku: T; sel: Record<string, string> }[];
}

/** Index any list of variant-shaped rows. */
export function indexOf<T extends VariantLike>(skus: readonly T[]): VariantIndex<T> {
  const byKey = new Map<string, T>();
  const entries: VariantIndex<T>["entries"] = [];
  for (const sku of skus) {
    byKey.set(sku.varietyKey, sku);
    entries.push({ sku, sel: selectionOf(sku) });
  }
  return { byKey, entries };
}

/** One country offer's SKUs — the storefront's entry point, unchanged. */
export function buildIndex(offer: CountryOffer | undefined): VariantIndex<ProductSku> {
  return indexOf(offer?.skus ?? []);
}

/**
 * The opening selection: the first IN-STOCK combination, falling back to the
 * first that exists at all.
 *
 * Opening on an out-of-stock variant would make a healthy product look dead
 * before the seller has touched anything.
 */
export function initialSelection<T extends VariantLike>(
  index: VariantIndex<T>,
): Record<string, string> {
  const preferred =
    index.entries.find((e) => e.sku.inStock) ?? index.entries[0];
  return preferred ? { ...preferred.sel } : {};
}

/**
 * Is `value` on axis `key` reachable, holding every OTHER chosen axis fixed?
 *
 * This is what dims "M / L / XL" the instant you pick Red on a product that
 * only stocks red in Small.
 */
export function isReachable<T extends VariantLike>(
  index: VariantIndex<T>,
  selection: Record<string, string>,
  key: string,
  value: string,
): boolean {
  return index.entries.some(({ sel }) => {
    if (sel[key] !== value) return false;
    for (const k of Object.keys(selection)) {
      if (k !== key && sel[k] !== selection[k]) return false;
    }
    return true;
  });
}

/**
 * Is `value` on axis `key` reachable AND buyable, holding the other axes fixed?
 *
 * The difference from `isReachable` is stock, and which one you want depends
 * on who is looking. A SELLER browsing the catalogue needs to know the
 * combination exists — it may be restocked, and they are deciding what to
 * list. A CUSTOMER on a landing page needs to know they can buy it today;
 * offering them a combination that cannot ship is a confirmation call that
 * ends in a cancellation.
 *
 * So the storefront picker dims on `isReachable` and the landing page dims on
 * this. Both still refuse to HIDE the value: hiding makes the range look
 * smaller than it is and makes the picker jump under a moving thumb.
 */
export function isAvailable<T extends VariantLike>(
  index: VariantIndex<T>,
  selection: Record<string, string>,
  key: string,
  value: string,
): boolean {
  return index.entries.some(({ sku, sel }) => {
    if (sel[key] !== value || !sku.inStock) return false;
    for (const k of Object.keys(selection)) {
      if (k !== key && sel[k] !== selection[k]) return false;
    }
    return true;
  });
}

/**
 * Apply a click, including on a dimmed value.
 *
 * The rule: the axis the seller JUST TOUCHED always wins. If that leaves the
 * other axes impossible, we adopt the full selection of the nearest SKU that
 * honours it (preferring one in stock) rather than showing an error.
 *
 * The alternative — silently falling back to "the first SKU" — is the one
 * behaviour worth refusing outright: the SKU code and the price on screen would
 * stop matching the swatches being looked at, and on a B2B page that is a real
 * order placed against the wrong code.
 */
export function applyChoice<T extends VariantLike>(
  index: VariantIndex<T>,
  selection: Record<string, string>,
  key: string,
  value: string,
): Record<string, string> {
  const next = { ...selection, [key]: value };
  if (index.byKey.has(canonicalKey(next))) return next;

  const candidates = index.entries.filter((e) => e.sel[key] === value);
  if (candidates.length === 0) return selection; // value doesn't exist at all

  // Prefer in stock, then the one needing the fewest other axes changed — so a
  // repair moves one swatch, not the whole picker.
  let best = candidates[0];
  let bestScore = -Infinity;
  for (const c of candidates) {
    let score = c.sku.inStock ? 100 : 0;
    for (const k of Object.keys(selection)) {
      if (k !== key && c.sel[k] === selection[k]) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return { ...best.sel };
}

/**
 * `applyChoice`, but repairing toward something the customer can actually buy.
 *
 * The difference is one line and it matters. `applyChoice` returns any
 * combination that EXISTS, because a seller browsing the catalogue wants to
 * see the variant they clicked even when it is out of stock — they are
 * deciding what to list, and stock returns.
 *
 * A customer is not. Sand exists in Max and is unstocked; the plain version
 * hands them `VP-SND-MAX` and lets them order something that cannot ship,
 * which surfaces as a confirmation call that ends in a cancellation. Here the
 * axis the customer touched still wins, but the OTHER axes repair among
 * in-stock rows only — so clicking a struck Sand moves Model back to Pro
 * rather than parking them on a dead SKU.
 *
 * When nothing on that value is buyable on ANY axis combination — a
 * single-axis product whose colour is simply sold out — the click is still
 * honoured and the page shows it as unavailable. Silently redirecting someone
 * to a different colour than the one they tapped is worse than telling them
 * the truth.
 */
export function applyChoiceAvailable<T extends VariantLike>(
  index: VariantIndex<T>,
  selection: Record<string, string>,
  key: string,
  value: string,
): Record<string, string> {
  const next = { ...selection, [key]: value };
  const exact = index.byKey.get(canonicalKey(next));
  if (exact?.inStock) return next;

  const candidates = index.entries.filter((e) => e.sel[key] === value && e.sku.inStock);
  if (candidates.length === 0) return exact ? next : selection;

  // Fewest other axes disturbed — a repair should move one control, not all.
  let best = candidates[0];
  let bestScore = -Infinity;
  for (const c of candidates) {
    let score = 0;
    for (const k of Object.keys(selection)) {
      if (k !== key && c.sel[k] === selection[k]) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return { ...best.sel };
}

/**
 * Carry the selection across a country switch.
 *
 * Same combination if the new country stocks it; otherwise its own opening
 * selection. Switching from Kuwait to Qatar should not silently change which
 * colour you were looking at when Qatar has that colour.
 */
export function carrySelection<T extends VariantLike>(
  index: VariantIndex<T>,
  previous: Record<string, string>,
): Record<string, string> {
  if (index.byKey.has(canonicalKey(previous))) return { ...previous };
  return initialSelection(index);
}

/**
 * Groups filtered to the axes this country's SKUs actually use.
 *
 * `products.varieties` describes the product globally; a given country may not
 * stock a whole axis. Rendering an axis with no reachable value at all would be
 * a picker that can only ever be wrong.
 */
export function activeGroups<T extends VariantLike>(
  groups: VarietyGroup[],
  index: VariantIndex<T>,
): VarietyGroup[] {
  if (index.entries.length === 0) return [];
  const present = new Set<string>();
  for (const { sel } of index.entries) {
    for (const k of Object.keys(sel)) present.add(k);
  }
  return groups
    .filter((g) => present.has(g.key))
    .map((g) => ({
      ...g,
      values: g.values.filter((v) =>
        index.entries.some((e) => e.sel[g.key] === v.value),
      ),
    }))
    .filter((g) => g.values.length > 0);
}
