import 'dotenv/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import pkg from '@prisma/client';
import argon2 from 'argon2';

const { PrismaClient } = pkg;
const url = new URL(process.env.DATABASE_URL);
const adapter = new PrismaMariaDb({
  host: url.hostname === 'localhost' ? '127.0.0.1' : url.hostname,
  port: Number(url.port || 3306),
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  database: decodeURIComponent(url.pathname.replace(/^\//, '')),
});
const prisma = new PrismaClient({ adapter });

const PERMISSIONS = [
  ['dashboard.view', 'dashboard'],
  ['orders.view', 'orders'], ['orders.manage', 'orders'],
  ['products.view', 'products'], ['products.manage', 'products'],
  ['leads.view', 'leads'], ['leads.manage', 'leads'],
  ['wallet.view', 'wallet'], ['wallet.manage', 'wallet'],
  ['users.view', 'users'], ['users.manage', 'users'],
  ['roles.view', 'roles'], ['roles.manage', 'roles'],
  ['permissions.view', 'permissions'], ['permissions.manage', 'permissions'],
  ['countries.view', 'countries'], ['countries.manage', 'countries'],
  ['settings.manage', 'settings'],
  ['profile.manage', 'profile'],
  ['logs.view', 'logs'],
  // Reading logs is diagnostic; deleting them destroys the evidence of an
  // incident. Anyone investigating should be able to look without also being
  // able to erase what they are looking at.
  ['logs.manage', 'logs'],
  // Separate from settings.manage on purpose: flushing a namespace on a busy
  // marketplace is a capacity event, so it is granted to whoever runs data
  // fixes without also handing them the debug/telemetry switches.
  ['cache.flush', 'cache'],
  ['exports.create', 'exports'],
  // ── Catalog content (dashboard sections) ───────────────────────────────────
  // Split view/manage like every pair above: "can see the category tree" and
  // "can rename a category the whole storefront navigates by" are not the same
  // trust.
  ['categories.view', 'categories'], ['categories.manage', 'categories'],
  ['collections.view', 'collections'], ['collections.manage', 'collections'],
  ['banners.view', 'banners'], ['banners.manage', 'banners'],
  ['service-requests.view', 'service-requests'],
  ['service-requests.manage', 'service-requests'],
  // ── Archive ────────────────────────────────────────────────────────────────
  // Deliberately NOT folded into the per-section `.manage` grants. Someone who
  // may archive a country is not automatically someone who may un-archive one:
  // restore is the operation that can silently republish retired content to the
  // public storefront, so it is granted on its own.
  // ── The product's four editable areas, one grant each ──────────────────────
  // A product is not one thing that one person owns. `products.manage` used to
  // mean "may change anything about a product", which put the person who fixes
  // a typo in the description and the person who moves 4,000 units of stock on
  // the same grant. Each dedicated page below is therefore its own trust:
  //
  //   products.manage   → the INFORMATION page (title, description, category,
  //                       thumbnail, gallery, slug, keywords) and create.
  //                       Kept under its existing key so no role loses its
  //                       primary product grant in the split.
  //   products.skus     → the MARKETS & SKUS page: which countries this sells
  //                       into, the option matrix, SKU codes, shipping lanes.
  //                       Everything on that page EXCEPT money and stock.
  //   products.pricing  → the money fields on that same page. Split because a
  //                       catalog operator building out a variant matrix and
  //                       whoever is allowed to set the selling price are
  //                       routinely two different people — and the price is the
  //                       field that costs money when it is wrong.
  //   products.stock    → the STOCK page: real units in and out. Deliberately
  //                       NOT part of `products.skus`: creating a SKU row is a
  //                       catalog act, declaring that 4,000 physical units
  //                       exist is a warehouse one.
  //
  // Backfilled below: every role that held `products.manage` before this split
  // receives all four, so the rename changes vocabulary and not one person's
  // access on the day it ships.
  ['products.skus', 'products'],
  ['products.pricing', 'products'],
  ['products.stock', 'products'],
  // Archiving a product takes its offers and SKUs down with it (one cascade
  // batch). Editing a product and retiring one are not the same decision, and
  // until now both rode `products.manage`.
  ['products.delete', 'products'],
  // The three approval gates. Separate from products.manage on purpose:
  // editing a product and DECIDING whether it goes live are different
  // trusts, and each gate is a different person in the real workflow.
  ['products.moderate', 'products'],
  ['products.callcenter', 'products'],
  ['products.approve', 'products'],
  // Direct publish — collapses all three gates in one click (ProductStatusService
  // #publishDirect). Distinct from `products.moderate/callcenter/approve`: those
  // are per-gate reviewer trusts, this is "skip the pipeline entirely", which is
  // its own, narrower grant.
  ['products.publish', 'products'],
  ['archive.view', 'archive'],
  ['archive.restore', 'archive'],
  // Force delete. The one irreversible act in the platform, and the reason it
  // is a THIRD grant rather than part of `archive.restore`: undoing a delete
  // and making it permanent are opposite decisions, and the person trusted with
  // the first is not automatically trusted with the second.
  ['archive.purge', 'archive'],
];

const SELLER_PERMS = [
  'dashboard.view', 'orders.view', 'products.view', 'wallet.view', 'profile.manage',
];

async function main() {
  // Permissions
  const permByKey = {};
  for (const [key, group] of PERMISSIONS) {
    permByKey[key] = await prisma.permission.upsert({
      where: { key }, update: { group }, create: { key, group },
    });
  }

  // Roles
  const superAdmin = await prisma.role.upsert({
    where: { key: 'super-admin' },
    update: {},
    create: { key: 'super-admin', name: 'Super Admin', scope: 'admin', isSystem: true, description: 'Full access' },
  });
  // "Merchant" is the role every platform signup gets. It used to be keyed
  // "seller" — rename in place so existing users keep their role link.
  const legacySeller = await prisma.role.findUnique({ where: { key: 'seller' } });
  const merchant = legacySeller
    ? await prisma.role.update({
        where: { id: legacySeller.id },
        data: { key: 'merchant', name: 'Merchant', description: 'Standard merchant account' },
      })
    : await prisma.role.upsert({
        where: { key: 'merchant' },
        update: {},
        create: { key: 'merchant', name: 'Merchant', scope: 'user', isSystem: true, description: 'Standard merchant account' },
      });

  // Role -> permission links
  const linkRolePerms = async (roleId, keys) => {
    for (const k of keys) {
      const permissionId = permByKey[k].id;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId, permissionId } },
        update: {},
        create: { roleId, permissionId },
      });
    }
  };
  await linkRolePerms(superAdmin.id, PERMISSIONS.map(([k]) => k));
  await linkRolePerms(merchant.id, SELLER_PERMS);

  // ── One-time backfill for the products.manage split ────────────────────────
  //
  // Before the split, `products.manage` meant "may change anything about a
  // product". Splitting it into four narrower grants must not quietly REVOKE
  // access on deploy day, so every role that already held it receives all four.
  //
  // Guarded by a marker setting rather than relying on the upsert being
  // idempotent: an upsert is idempotent but not *inert*. Once an admin has
  // deliberately revoked `products.stock` from a role, the next unguarded seed
  // run would hand it straight back, and a permission that reappears by itself
  // is worse than one that was never split.
  const BACKFILL_KEY = 'products_perm_split_backfilled';
  const marker = await prisma.appSetting.findUnique({ where: { key: BACKFILL_KEY } });
  if (!marker) {
    const SPLIT_OFF = ['products.skus', 'products.pricing', 'products.stock', 'products.delete'];
    const managers = await prisma.rolePermission.findMany({
      where: { permissionId: permByKey['products.manage'].id },
      select: { roleId: true },
    });
    for (const { roleId } of managers) await linkRolePerms(roleId, SPLIT_OFF);
    await prisma.appSetting.create({
      data: {
        key: BACKFILL_KEY,
        value: true,
        description:
          'Internal marker: the one-time grant of products.skus/pricing/stock/delete to every role that held products.manage before the split. Never re-run — see prisma/seed.mjs.',
      },
    });
    console.log(`Backfilled the products.manage split onto ${managers.length} role(s).`);
  }

  // Platform settings (super-admin managed). Never clobber existing values.
  const SETTINGS = [
    ['debug_mode', false, 'When ON, API errors include full developer detail (original message, stack, path) and the frontend renders the detailed error view.'],
    ['diagnostics_mode', false, 'When ON, the frontend console prints performance & status telemetry (per-query timings, token lifetimes, JS failures) and the API attaches per-request timing extensions.'],
    ['perf_log_mode', false, 'When ON, every GraphQL operation (with its SQL queries and timings) and every page load/navigation is persisted to hourly JSONL files for the performance logs page. Query parameter values are never stored.'],
  ];
  for (const [key, value, description] of SETTINGS) {
    await prisma.appSetting.upsert({
      where: { key }, update: {}, create: { key, value, description },
    });
  }

  // Demo accounts (2FA off for easy testing; toggle in account settings later)
  const mkUser = async (email, first, last, roleId, password) => {
    const hash = await argon2.hash(password);
    return prisma.user.upsert({
      where: { email },
      update: { roleId, status: 'active', emailVerifiedAt: new Date() },
      create: {
        firstName: first, lastName: last, email, password: hash,
        status: 'active', emailVerifiedAt: new Date(), twoFactorEmail: false,
        countryCode: 'MA', roleId,
      },
    });
  };
  await mkUser('admin@clickshare.store', 'Admin', 'User', superAdmin.id, 'Admin@12345');
  await mkUser('seller@clickshare.store', 'Demo', 'Seller', merchant.id, 'Seller@12345');

  const counts = {
    permissions: await prisma.permission.count(),
    roles: await prisma.role.count(),
    users: await prisma.user.count(),
  };
  console.log('Seed complete:', counts);
  console.log('Login: admin@clickshare.store / Admin@12345  (super-admin, 2FA off)');
  console.log('Login: seller@clickshare.store / Seller@12345 (seller, 2FA off)');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
