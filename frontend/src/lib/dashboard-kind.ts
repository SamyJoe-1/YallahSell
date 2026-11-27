/**
 * Which dashboard the signed-in account sees (agency spec, Part 7).
 *
 *   staff     the admin dashboard, every merchant
 *   agency    admin-like read access scoped to ITS merchants; merchant-grade actions
 *   merchant  the curated seller dashboard
 *
 * An agency behaves as a MERCHANT for ACTIONS (no create/import/status/etc. —
 * the backend refuses them anyway) and as STAFF for the merchant filter and the
 * merchant column (its scoped picker lists only its own merchants).
 */
export type DashboardKind = "staff" | "agency" | "merchant";

export function dashboardKind(roleKey?: string | null): DashboardKind {
  if (roleKey === "merchant") return "merchant";
  if (roleKey === "agency") return "agency";
  return "staff";
}

/** Merchant-grade action rights: a merchant OR an agency (never staff). */
export function hasMerchantActions(roleKey?: string | null): boolean {
  return roleKey === "merchant" || roleKey === "agency";
}
