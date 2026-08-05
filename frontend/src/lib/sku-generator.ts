/**
 * Client-side mirror of the backend's `AdminProductService#skuCode()`.
 *
 * Same format — `{COUNTRYCODE}-{TITLEINITIALS}-{RANDOM101-999}{productId}` —
 * so the code shown to the user before save matches what the server would
 * generate. The value produced here is UI feedback only: the persisted,
 * authoritative code always comes back from the server response after save
 * (which also retries on collision against `ProductSku.code`'s unique index,
 * something a pure client-side function cannot check).
 */
export function generateSkuCode(
  countryCode: string,
  titleEn: string,
  productId?: number,
): string {
  const titleInitials =
    titleEn
      .split(/\s+/)
      .map((word) => word.replace(/[^a-zA-Z0-9]/g, ""))
      .filter((word) => word.length > 0)
      .map((word) => word.charAt(0).toUpperCase())
      .join("") || "X";

  const random = 101 + Math.floor(Math.random() * 899); // 101–999 inclusive
  return `${countryCode}-${titleInitials}-${random}${productId ?? ""}`.toUpperCase();
}
