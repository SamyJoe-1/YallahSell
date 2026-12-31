/**
 * The platform's built-in role catalogue — the ONE list, the same way
 * `permissions.mjs` is the one list of keys.
 *
 * Split out of `seed.mjs` for the same reason permissions were: so that
 * `scripts/sync-roles.mjs` can create a missing role (and backfill its grants)
 * on a LIVE database without running the full seed, which also rewrites every
 * demo-user password hash.
 *
 * Every role's `permissions` array is DERIVED from `PERMISSIONS`, never a
 * hand-kept parallel list — a set-subtraction from "everything", so a
 * permission added to the vocabulary flows into `developer` / `super-admin` /
 * `admin` automatically and can only be *missing* from a role on purpose.
 *
 * ── Doctrine (§2.1, §5.1) ────────────────────────────────────────────────────
 * These rows are read on every guard check and every `me()` through
 * `AuthzService.getEffectivePermissions`, which is cache-first (Redis
 * `authz:v{N}:perms:u{id}`, TTL 24h). Nothing here touches a hot MySQL path:
 * the seeder/sync writes rows, the read side never re-queries them per request.
 * The sync script bumps `ver:authz` when it changes a grant so the sidebar
 * doesn't lag a stale generation.
 */

import { PERMISSIONS, SELLER_PERMS, AGENCY_PERMS, AGENCY_ONLY_KEYS } from './permissions.mjs';

/** Every permission key, in declaration order. */
export const ALL_PERMISSION_KEYS = PERMISSIONS.map(([k]) => k);

const KEY_SET = new Set(ALL_PERMISSION_KEYS);

/** Drop `remove` (keys, or arrays of keys) from `base`, order preserved. */
const without = (base, ...remove) => {
  const drop = new Set(remove.flat());
  return base.filter((k) => !drop.has(k));
};

// ── Named groupings the role definitions subtract ────────────────────────────

/**
 * The "Toggler Settings" pages — the Settings nav group's children:
 * general settings, the two log viewers (both ride `logs.view`), log deletion,
 * and the cache-flush screen. `super-admin` is defined as "everything except
 * these"; every role below it inherits the exclusion.
 */
const TOGGLER_SETTINGS_KEYS = [
  'settings.manage',
  'logs.view',
  'logs.manage',
  'cache.flush',
];

/**
 * The irreversible / archive-delete grants. `admin` = `super-admin` minus
 * these: an admin may archive-restore, but not archive-purge, and cannot
 * hard-delete an order or a product. (`orders.status.cancel` is NOT here — the
 * owner was explicit that killing an order is a call-center act, not "delete".)
 */
const DELETE_GRANTS_KEYS = [
  'orders.delete',
  'products.delete',
  'archive.purge',
];

/**
 * The manage / mutate side of the sections `moderation` may only READ.
 * Owner's words: "remove sensitive pages like Access Control and not able to
 * edit users or countries or finance or archive or content" — so Moderation
 * keeps every `*.view` of those areas and loses the write half.
 *
 * `users.viewPii` is included (removed) as a deliberate judgement call: it is
 * technically a read, but it is the read of a customer's email + phone, and
 * "sensitive" is exactly what the owner flagged the Users area as — but the
 * owner's call is that Moderation DOES see contact details, so `users.viewPii`
 * stays granted; only the write side of Users is removed.
 */
const MODERATION_LOCKED_KEYS = [
  // Access Control — Roles & Permissions (Activity Logs stays: it is read-only)
  'roles.manage',
  'permissions.manage',
  // Users — read yes (incl. PII / contact columns), edit + status no
  'users.manage',
  'users.setStatus',
  // Agents page — Moderation may look and open analytics, not change anyone.
  'agents.create',
  'agents.edit',
  'agents.setStatus',
  // Countries, Exchange Rates, Shipping Lanes — read-only
  'countries.create',
  'countries.edit',
  'countries.delete',
  'exchangeRates.manage',
  'shippingLanes.manage',
  // Finance — self wallet view stays; everyone-else + policy editing goes
  'wallet.manage',
  'wallet.review',
  'wallet.viewAll',
  'wallet.company.view',
  // Invoices (046) — Moderation may READ the invoice table (`wallet.invoices.
  // view` stays) but not move money or rewire a merchant's banking detail.
  'wallet.invoices.settle',
  'wallet.bankAccounts.manage',
  // Wallets (052) — the fleet-wide zero-out is the sharpest act on the page.
  'wallet.reset',
  // Trader wallet (140): may look, may not move or price a trader's money.
  'traders.wallet.manage',
  // Order Purchases (145): supplier money and real stock — off for Moderation
  // until someone grants it on the Roles page.
  ...ALL_PERMISSION_KEYS.filter((k) => k.startsWith('purchases.')),
  'profile-fees.manage',
  'margin-profiles.manage',
  // Archive — may look, may not restore (purge already gone with DELETE_GRANTS)
  'archive.restore',
  // Content toggler
  'categories.manage',
  'collections.manage',
  'banners.manage',
  // A merchant-owned integration is not Moderation's to rewire — or to destroy
  'integrations.manage',
  'integrations.delete',
  'integrations.reset',
];

// ── The four "everything minus …" tiers ─────────────────────────────────────

/**
 * Grants that stop at `super-admin` — `admin` and everything below never get
 * them, even though `admin` is otherwise "super-admin minus the delete grants".
 *
 *   users.accessLink  impersonation. One-time login-as-user link. A capability
 *                     this sharp is held by the top two tiers only; `admin` is
 *                     a broad operational role and this is not an operational
 *                     act.
 */
// qs-integration.access (066): holds the carrier credentials and drives WFD→DIP,
// so like impersonation it is top-tier only.
const TOP_TIER_ONLY_KEYS = [
  'users.accessLink',
  'qs-integration.access',
  'qs-integration.connection',
  'qs-integration.cron',
  // (082) holds third-party API credentials and pushes the whole catalogue.
  'custom-platform.access',
  // (096) mints credentials for the public merchant API.
  'api-access.manage',
  // Applying a bulk QS scan to real stock — rewrites many SKUs at once.
  'stock.sync-apply',
];

const developerPerms = ALL_PERMISSION_KEYS;
const superAdminPerms = without(ALL_PERMISSION_KEYS, TOGGLER_SETTINGS_KEYS, AGENCY_ONLY_KEYS);
const adminPerms = without(superAdminPerms, DELETE_GRANTS_KEYS, TOP_TIER_ONLY_KEYS);
const moderationPerms = without(adminPerms, MODERATION_LOCKED_KEYS);

// ── The scoped operational roles (explicit allow-lists) ─────────────────────

/**
 * Supervisor — Orders + Products only. Products READ-ONLY. On Orders they may
 * do everything EXCEPT archive-delete an order, and they are the floor for the
 * four acts the owner reserved for "Supervisor and above": reset,
 * back-to-pending, and editing the primary / final price.
 */
const supervisorPerms = [
  'dashboard.view',
  'profile.manage',
  // Products — look, don't touch
  'products.view',
  // The Agents page — the call-center team (Supervisor / Agent / Super Agent).
  'agents.view',
  'agents.create',
  'agents.edit',
  'agents.setStatus',
  'agents.viewReports',
  // Geography — Countries are look-only; Cities and Areas are theirs to edit.
  'countries.view',
  'cities.view',
  'cities.create',
  'cities.edit',
  'areas.view',
  'areas.create',
  'areas.edit',
  // Orders — full reach across everyone's orders, no archive-delete
  'orders.view',
  'orders.viewAll',
  'orders.manage',
  'orders.status.advance',
  'orders.status.cancel',
  'orders.status.back',
  'orders.dispatch.advance',
  'orders.reset',
  'orders.items.edit',
  'orders.sellPrice.edit',
  'orders.primaryTotal.edit',
  'orders.client.edit',
  'orders.finalTotal.edit',
  'orders.finance.viewFees',
  'orders.finance.viewMarketer',
  'orders.finance.viewCompany',
  'orders.create',
  'orders.import',
  'orders.export',
  'reports.viewOwnAgent',
  'clients.viewGroups',
  'clients.export',
  // Sees only HIS OWN numbers on the new Agent-analytics page (agent_id = me).
];

/**
 * Agent — a call-center operator. Sees only their OWN orders: `orders.view`
 * WITHOUT `orders.viewAll`, so the server scopes every query to `agent_id =
 * me` (same mechanism as a merchant seeing only their own). Inside one of his
 * orders he can do everything EXCEPT the four Supervisor-and-above acts
 * (reset, back-to-pending, primary-price edit, final-price edit). He may type
 * ONE order into the form (`orders.create`) but NOT push a file
 * (`orders.import`), and he never sees the finance card
 * (`orders.finance.*`) or the audit trail (`activity.view`).
 *
 * NOTE — the "a single order an agent creates is auto-assigned to that agent"
 * rule is order-create SERVICE logic, not a permission. It is not part of this
 * seeder and must be built in the intake service separately.
 */
const agentPerms = [
  'dashboard.view',
  'profile.manage',
  'products.view',
  'orders.view',
  'orders.status.advance',
  'orders.status.cancel',
  'orders.dispatch.advance',
  'orders.items.edit',
  'orders.sellPrice.edit',
  'orders.client.edit',
  'orders.finalTotal.request',
  'orders.create',
  'orders.export',
  'reports.viewOwnAgent',
  'clients.viewGroups',
  'clients.export',
  // Sees only HIS OWN numbers on the new Agent-analytics page (agent_id = me).
];

/**
 * Marketing — Products and Users READ-ONLY; full control of the Content
 * toggler (categories, collections, banners).
 */
const marketingPerms = [
  'dashboard.view',
  'profile.manage',
  'products.view',
  'users.view',
  'categories.view',
  'categories.manage',
  'collections.view',
  'collections.manage',
  'banners.view',
  'banners.manage',
];

/** Staff — Products READ-ONLY, nothing else. */
const staffPerms = [
  'dashboard.view',
  'profile.manage',
  'products.view',
];

/**
 * The built-in roles, in privilege order. `isSystem: true` on all of them —
 * they are protected from deletion in the Roles UI. `merchant` is the only
 * `user`-scope role; everything else is staff (`admin` scope).
 *
 * `merchant` is included here (not seeded ad-hoc) so there is ONE place that
 * lists every built-in role; its grants stay `SELLER_PERMS` from
 * `permissions.mjs`.
 */
export const ROLES = [
  {
    key: 'developer',
    name: 'Developer',
    scope: 'admin',
    description: 'Full platform access — every permission, including the Settings toggler pages.',
    permissions: developerPerms,
  },
  {
    key: 'super-admin',
    name: 'Super Admin',
    scope: 'admin',
    description: 'Everything except the Settings toggler pages (general settings, app / performance logs, cache flush).',
    permissions: superAdminPerms,
  },
  {
    key: 'admin',
    name: 'Admin',
    scope: 'admin',
    description: 'Super Admin without the hard-delete / purge grants (order delete, product delete, archive purge).',
    permissions: adminPerms,
  },
  {
    key: 'moderation',
    name: 'Moderation',
    scope: 'admin',
    description: 'Admin, but read-only on Access Control, Users, Countries, Finance, Archive and Content. Keeps the product approval gates.',
    permissions: moderationPerms,
  },
  {
    key: 'supervisor',
    name: 'Supervisor',
    scope: 'admin',
    description: 'Full control of Orders (except archive-delete); Products read-only.',
    permissions: supervisorPerms,
  },
  {
    key: 'agent',
    name: 'Agent',
    scope: 'admin',
    description: 'Own orders only — full handling except reset, back-to-pending and price edits. Single-order create, no bulk import, no finance, no activity log.',
    permissions: agentPerms,
  },
  {
    key: 'marketing',
    name: 'Marketing',
    scope: 'admin',
    description: 'Products and Users read-only; full control of Content (categories, collections, banners).',
    permissions: marketingPerms,
  },
  {
    key: 'staff',
    name: 'Staff',
    scope: 'admin',
    description: 'Products read-only.',
    permissions: staffPerms,
  },
  {
    key: 'merchant',
    name: 'Merchant',
    scope: 'user',
    description: 'Standard merchant account.',
    permissions: SELLER_PERMS,
  },
  {
    key: 'agency',
    name: 'Agency',
    scope: 'agency',
    description: 'Agency account: a merchant that also sees its own merchants (read-only on their data). Created by staff only.',
    permissions: AGENCY_PERMS,
  },
];

/**
 * Legacy key renames, applied BEFORE the upsert loop so a rename keeps the
 * existing row (and all its `user_roles` memberships) instead of orphaning it
 * and creating a fresh empty one:
 *
 *   super-admin -> developer   The old "holds every permission" role becomes
 *                              Developer; a NEW, capped `super-admin` is then
 *                              created by the upsert loop.
 *   seller      -> merchant    The historical signup role key.
 *
 * Each entry only fires when the `from` row exists and the `to` key is free.
 */
export const ROLE_RENAMES = [
  ['super-admin', 'developer'],
  ['seller', 'merchant'],
];

// ── Fail loud on a typo: every referenced key must be in the vocabulary ──────
{
  const bad = [];
  for (const r of ROLES) {
    for (const k of r.permissions) {
      if (!KEY_SET.has(k)) bad.push(`${r.key} -> ${k}`);
    }
  }
  if (bad.length) {
    throw new Error(
      `roles.mjs references permission keys absent from permissions.mjs:\n  ${bad.join('\n  ')}`,
    );
  }
}
