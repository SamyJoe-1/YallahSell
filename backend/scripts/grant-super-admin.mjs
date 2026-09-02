/**
 * Grant EVERY permission to the super-admin role.
 *
 *   npm run perms:grant          apply
 *   npm run perms:grant -- --dry report only, change nothing
 *
 * Why a script and not a one-off query pasted into a client:
 *   The permission set grows every time a section is added. A query typed once
 *   is correct for exactly one afternoon; this is correct every time it runs,
 *   and it runs in seconds. Re-run it after any migration or deploy that adds
 *   permission keys.
 *
 * What it does, in order:
 *   1. Upserts the canonical key list from prisma/seed.mjs, so keys added in
 *      code exist as rows even if the full seed was never re-run.
 *   2. Links super-admin to EVERY permission row present in the table — not
 *      just the canonical list. Anything inserted by a migration, by hand, or
 *      by a future feature is swept in too. This is the step that makes the
 *      guarantee unconditional.
 *
 * `INSERT IGNORE` against the (role_id, permission_id) unique key makes step 2
 * idempotent and, more importantly, safe to run while the application is live:
 * it never deletes a grant, so no request can observe super-admin mid-revoke.
 */
import 'dotenv/config';
import mariadb from 'mariadb';

const DRY = process.argv.includes('--dry');

// Kept in sync with prisma/seed.mjs. Duplicated deliberately: this script must
// work against a database whose seed has never been run, and importing the seed
// would execute it.
const CANONICAL = [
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
  ['logs.view', 'logs'], ['logs.manage', 'logs'],
  ['cache.flush', 'cache'],
  ['exports.create', 'exports'],
  ['categories.view', 'categories'], ['categories.manage', 'categories'],
  ['collections.view', 'collections'], ['collections.manage', 'collections'],
  ['banners.view', 'banners'], ['banners.manage', 'banners'],
  ['service-requests.view', 'service-requests'],
  ['service-requests.manage', 'service-requests'],
  // The product's four editable areas, one grant each — see seed.mjs for why
  // each dedicated page is its own trust.
  ['products.skus', 'products'],
  ['products.pricing', 'products'],
  ['products.stock', 'products'],
  ['products.delete', 'products'],
  // The three approval gates. Separate from products.manage on purpose:
  // editing a product and DECIDING whether it goes live are different
  // trusts, and each gate is a different person in the real workflow.
  ['products.moderate', 'products'],
  ['products.callcenter', 'products'],
  ['products.approve', 'products'],
  ['products.publish', 'products'],
  ['archive.view', 'archive'], ['archive.restore', 'archive'],
  ['archive.purge', 'archive'],
];

const url = new URL(process.env.DATABASE_URL);
const conn = await mariadb.createConnection({
  host: url.hostname === 'localhost' ? '127.0.0.1' : url.hostname,
  port: Number(url.port || 3306),
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  database: decodeURIComponent(url.pathname.replace(/^\//, '')),
});

// The "holds every permission" role. Keyed `super-admin` until the role
// catalogue split (prisma/roles.mjs) renamed it to `developer` and gave
// `super-admin` a deliberately CAPPED grant set. Target `developer` when it
// exists so this script never re-inflates the capped role past its cap.
const [role] = await conn.query(
  "SELECT id, name FROM roles WHERE `key` IN ('developer', 'super-admin') ORDER BY `key` = 'developer' DESC LIMIT 1",
);
if (!role) {
  console.error("No 'developer' or 'super-admin' role — run `npx prisma db seed` first.");
  await conn.end();
  process.exit(1);
}
console.log(`granting every permission to role "${role.name}" (id ${role.id})`);

// ── 1. Make sure every canonical key exists ──────────────────────────────────
const existing = new Set(
  (await conn.query('SELECT `key` FROM permissions')).map((r) => r.key),
);
const missing = CANONICAL.filter(([k]) => !existing.has(k));

if (missing.length && !DRY) {
  for (const [key, group] of missing) {
    // Timestamps are written explicitly: the columns are NOT NULL without a
    // DEFAULT, because Prisma normally supplies them from the client side.
    await conn.query(
      'INSERT INTO permissions (`key`, `group`, created_at, updated_at) VALUES (?, ?, NOW(3), NOW(3))',
      [key, group],
    );
  }
}
console.log(
  missing.length
    ? `${DRY ? 'would insert' : 'inserted'} ${missing.length} new permission(s): ${missing.map(([k]) => k).join(', ')}`
    : 'all canonical permissions already present',
);

// ── 2. Link super-admin to everything that exists ────────────────────────────
const [{ total }] = await conn.query('SELECT COUNT(*) AS total FROM permissions');
const [{ held }] = await conn.query(
  'SELECT COUNT(*) AS held FROM role_permissions WHERE role_id = ?',
  [role.id],
);

if (!DRY) {
  await conn.query(
    `INSERT IGNORE INTO role_permissions (role_id, permission_id)
     SELECT ?, p.id FROM permissions p`,
    [role.id],
  );
}

const [{ now }] = await conn.query(
  'SELECT COUNT(*) AS now FROM role_permissions WHERE role_id = ?',
  [role.id],
);

// Prove it rather than assert it: ask the database which permissions the role
// still lacks, and print them. An empty list is the actual guarantee.
const gaps = await conn.query(
  `SELECT p.\`key\` FROM permissions p
     LEFT JOIN role_permissions rp
       ON rp.permission_id = p.id AND rp.role_id = ?
    WHERE rp.permission_id IS NULL
    ORDER BY p.\`key\``,
  [role.id],
);

console.log(`\nrole: ${role.name} (#${role.id})`);
console.log(`permissions in database : ${Number(total)}`);
console.log(`held before             : ${Number(held)}`);
console.log(`held now                : ${Number(now)}`);
console.log(
  gaps.length === 0
    ? '\nSUPER-ADMIN HOLDS EVERY PERMISSION — no gaps.'
    : `\nSTILL MISSING (${gaps.length}): ${gaps.map((g) => g.key).join(', ')}`,
);

if (DRY) console.log('\n(dry run — nothing was written)');

await conn.end();
process.exit(gaps.length === 0 || DRY ? 0 : 1);
