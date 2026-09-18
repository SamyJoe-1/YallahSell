/**
 * Client-side mirror of the backend's `AdminProductService#skuCode()`.
 *
 * Same format — `{COUNTRYCODE}-{TITLEINITIALS}-{RANDOM101-999}{productId}` —
 * so the code shown to the user before save matches what the server would
 * generate. The value produced here is UI feedback only: the persisted,
 * authoritative code always comes back from the server response after save
 * (which also retries on collision against `ProductSku.code`'s unique index,
 * something a pure client-side function cannot check).
 *
 * `traderCode` (1-3 uppercase letters, from the product's Assigned Traders —
 * step 1 of the wizard, the only place a trader is ever picked) inserts one
 * extra segment right after the country code:
 * `{COUNTRY}-{TRADER}-{TITLEINITIALS}-{RANDOM}{ID}`. Nothing else about the
 * format changes, and a product with no trader assigned gets the old format
 * exactly as before.
 */
export function generateSkuCode(
  countryCode: string,
  titleEn: string,
  productId?: number,
  traderCode?: string,
): string {
  const random = 101 + Math.floor(Math.random() * 899); // 101–999 inclusive
  const traderSegment = traderCode ? `${traderCode}-` : "";
  return `${countryCode}-${traderSegment}${titleInitials(titleEn)}-${random}${productId ?? ""}`.toUpperCase();
}

/** Uppercase initials of every word in a title — `"X"` for an empty/non-alnum one. */
function titleInitials(titleEn: string): string {
  return (
    titleEn
      .split(/\s+/)
      .map((word) => word.replace(/[^a-zA-Z0-9]/g, ""))
      .filter((word) => word.length > 0)
      .map((word) => word.charAt(0).toUpperCase())
      .join("") || "X"
  );
}

/**
 * A 2-character code for one variant value — `"LG"` -> `"LG"`, `"Extra
 * Large"` -> `"EL"` (first letter of each of the first two words), a single
 * word -> its own first two characters (`"Large"` -> `"LA"`).
 */
export function twoCharVariantCode(valueLabel: string): string {
  const words = valueLabel
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length >= 2) {
    return (words[0].charAt(0) + words[1].charAt(0)).toUpperCase();
  }
  const clean = (words[0] ?? "").replace(/[^a-zA-Z0-9]/g, "");
  return (clean.slice(0, 2) || "XX").toUpperCase();
}

/**
 * The SKU for a NEWLY generated variant-combination row — never called for a
 * combination that already has a saved SKU (`reconcileSkus`, the one caller,
 * carries an existing row's code over untouched instead).
 *
 * The FIRST new value of a freshly-introduced variant anchors on the
 * product's existing main SKU (`mainSku`) when there is one, so the base
 * product's own code stays visible in its first variant value. Every OTHER
 * new value builds off the product's title instead, so sibling values never
 * collide on the same base.
 */
export function generateVariantSkuCode(params: {
  valueLabel: string;
  isFirstNewValue: boolean;
  mainSku?: string;
  titleEn: string;
}): string {
  const suffix = twoCharVariantCode(params.valueLabel);
  const base =
    params.isFirstNewValue && params.mainSku?.trim()
      ? params.mainSku.trim()
      : titleInitials(params.titleEn);
  return `${base}-${suffix}`.toUpperCase();
}
