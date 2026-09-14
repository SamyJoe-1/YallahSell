/**
 * The permissions a `scope: 'user'` role (merchant today, and whatever joins
 * it later) is allowed to hold.
 *
 * This exists because of an incident: the `merchant` role was granted
 * `users.view` — a staff-exclusive key by construction (see
 * notifications.types.ts's AUDIENCE map) — for roughly an hour in production.
 * Every merchant on the platform could, for that window, see every other
 * user's sign-up notifications and open the admin Users list (names, emails,
 * phone numbers). Nothing in the permission model stopped it: `Permission`
 * has no scope of its own, only `Role` does, so a role edit through the admin
 * UI (or a direct DB write) could attach any key to any role with no check
 * that the two even belong together.
 *
 * This list is the check. It mirrors `SELLER_PERMS` in
 * `backend/prisma/permissions.mjs` — the seed's own definition of what a
 * merchant may do — and MUST be kept in sync with it by hand: the seed file
 * is `.mjs` and cannot be imported into this Nest build, so there is
 * deliberately no cleverness here, just the same list twice, checked in two
 * different places. A permission absent from both is refused for a user-scope
 * role; a permission that legitimately belongs to a new user-scope role gets
 * added to both lists in the same commit.
 */
export const USER_SCOPE_ALLOWED_PERMISSIONS: ReadonlySet<string> = new Set([
  'dashboard.view',
  'orders.view', 'orders.finance.viewMarketer', 'orders.export',
  'products.view', 'products.request',
  'reports.viewOwn',
  'wallet.view', 'profile.manage',
  'integrations.view', 'integrations.manage',
  'landing-pages.view', 'landing-pages.manage',
]);
