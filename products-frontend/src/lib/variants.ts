import type { CountryOffer, ProductSku, VarietyGroup } from "./catalog";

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

export function selectionOf(sku: ProductSku): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of sku.selection) out[s.key] = s.value;
  return out;
}

export interface VariantIndex {
  /** varietyKey → SKU. The whole picker is lookups against this. */
  byKey: Map<string, ProductSku>;
  /** Same SKUs, with their selection pre-expanded (built once, not per render). */
  entries: { sku: ProductSku; sel: Record<string, string> }[];
}

export function buildIndex(offer: CountryOffer | undefined): VariantIndex {
  const byKey = new Map<string, ProductSku>();
  const entries: VariantIndex["entries"] = [];
  for (const sku of offer?.skus ?? []) {
    byKey.set(sku.varietyKey, sku);
    entries.push({ sku, sel: selectionOf(sku) });
  }
  return { byKey, entries };
}

/**
 * The opening selection: the first IN-STOCK combination, falling back to the
 * first that exists at all.
 *
 * Opening on an out-of-stock variant would make a healthy product look dead
 * before the seller has touched anything.
 */
export function initialSelection(index: VariantIndex): Record<string, string> {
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
export function isReachable(
  index: VariantIndex,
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
export function applyChoice(
  index: VariantIndex,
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
 * Carry the selection across a country switch.
 *
 * Same combination if the new country stocks it; otherwise its own opening
 * selection. Switching from Kuwait to Qatar should not silently change which
 * colour you were looking at when Qatar has that colour.
 */
export function carrySelection(
  index: VariantIndex,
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
export function activeGroups(
  groups: VarietyGroup[],
  index: VariantIndex,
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
