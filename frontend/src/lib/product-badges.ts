/**
 * The fixed set of values `products.badge` may hold.
 *
 * `badge` is a free VARCHAR(120) in the schema, but the product only ever wears
 * one of a short, curated list — the same strings the homepage rails and the
 * `badge_color` mapping (catalog migration 004) are written against. Keeping the
 * list here, as data, means the edit form offers exactly those and nothing a
 * typo away from them.
 *
 * Order is display order. `value` is what lands in the column; the storefront
 * localises the label itself, so the label here is the admin-facing English one.
 */
export interface BadgeOption {
  value: string;
  label: string;
}

export const PRODUCT_BADGES: readonly BadgeOption[] = [
  { value: "new", label: "New" },
  { value: "top_selling", label: "Top Selling" },
  { value: "bestseller", label: "Best Seller" },
  { value: "limited", label: "Limited" },
  { value: "sale", label: "Sale" },
] as const;

/** For the label of a stored value that is no longer in the curated list. */
export function badgeLabel(value: string | null | undefined): string {
  if (!value) return "";
  return PRODUCT_BADGES.find((b) => b.value === value)?.label ?? value;
}
