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
  const titleInitials =
    titleEn
      .split(/\s+/)
      .map((word) => word.replace(/[^a-zA-Z0-9]/g, ""))
      .filter((word) => word.length > 0)
      .map((word) => word.charAt(0).toUpperCase())
      .join("") || "X";

  const random = 101 + Math.floor(Math.random() * 899); // 101–999 inclusive
  const traderSegment = traderCode ? `${traderCode}-` : "";
  return `${countryCode}-${traderSegment}${titleInitials}-${random}${productId ?? ""}`.toUpperCase();
}
