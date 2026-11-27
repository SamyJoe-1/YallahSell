/**
 * The permissions a `scope: 'agency'` role may hold. Mirror of
 * `AGENCY_PERMS` in `backend/prisma/permissions.mjs` (the seed is `.mjs` and
 * cannot be imported into this Nest build, so the list is deliberately
 * written twice and checked by `agency-permissions.spec.ts`).
 *
 * An agency is "a merchant that also sees its merchants": merchant action
 * rights, widened to its merchant set by the `*Agency` keys. No `*.viewAll`,
 * no order/product/wallet mutation keys — see FORBIDDEN_FOR_AGENCY.
 */
export const AGENCY_SCOPE_ALLOWED_PERMISSIONS: ReadonlySet<string> = new Set([
  'dashboard.view',
  'orders.view', 'orders.export', 'orders.viewAgency', 'nav.merchantsOrders',
  'orders.finance.viewMarketer',
  'reports.viewOwn', 'reports.viewAgency',
  'products.view', 'products.request', 'products.viewAgency',
  'wallet.view', 'wallet.export', 'wallet.viewAgency',
  'wallet.bankAccounts.manageAgency', 'profile.manage',
  'profile-fees.viewAgency', 'margin-profiles.viewAgency',
  'integrations.view', 'integrations.manage', 'integrations.viewAgency',
  'landing-pages.view', 'landing-pages.manage', 'landing-pages.viewAgency',
  'agency.merchants.view', 'agency.merchants.create',
  'agency.merchants.edit', 'agency.merchants.setStatus',
  'subscriptions.viewOwn', 'subscriptions.pay',
]);

/** Exact keys and `prefix.*` families an agency must never hold (asserted in spec). */
export const FORBIDDEN_FOR_AGENCY: readonly string[] = [
  'orders.viewAll', 'reports.view', 'products.viewAll',
  'wallet.viewAll', 'wallet.invoices.view', 'integrations.viewAll', 'landing-pages.viewAll',
  'orders.create', 'orders.import', 'orders.reset', 'orders.markPaid',
  'orders.refund', 'orders.delete', 'orders.items.edit',
  'wallet.review', 'wallet.reset', 'wallet.invoices.settle',
  'profile-fees.manage', 'margin-profiles.manage',
  'products.manage', 'products.stock', 'products.skus', 'products.publish', 'products.delete',
  'agencies.manage', 'subscriptions.manage',
  'users.*', 'orders.status.*', 'roles.*', 'permissions.*', 'settings.*', 'archive.*',
];

export function isForbiddenForAgency(key: string): boolean {
  return FORBIDDEN_FOR_AGENCY.some((f) =>
    f.endsWith('.*') ? key.startsWith(f.slice(0, -1)) : key === f,
  );
}
