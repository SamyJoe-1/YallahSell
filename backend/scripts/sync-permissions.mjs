/**
 * Bring an already-seeded database's permission rows in line with the code.
 *
 * WHY THIS EXISTS SEPARATELY FROM THE SEED
 * ─────────────────────────────────────────
 * `seed.mjs` also creates roles and re-runs `mkUser()` for every demo account,
 * which rewrites their password hashes. That is correct for a fresh install and
 * destructive on a live one — so "we added a permission" must not require
 * running it. This script does ONLY the permission half: upsert every key the
 * code declares, then grant the full set to super-admin.
 *
 * The failure it prevents is not hypothetical. `users.viewPii` was enforced in
 * six places and never seeded, so the row did not exist, nobody could hold it,
 * and every email and phone column in the dashboard rendered blank — including
 * for super-admin. A permission that is checked but not seeded is an outage
 * wearing a security control's clothes.
 *
 * Idempotent. Re-running changes nothing and reports zero new grants.
 *
 *   node scripts/sync-permissions.mjs            additive only
 *   node scripts/sync-permissions.mjs --reset    also re-grant developer + merchant everything
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import pkg from '@prisma/client';
import Redis from 'ioredis';
import { PERMISSIONS, SELLER_PERMS } from '../prisma/permissions.mjs';
import { ROLES } from '../prisma/roles.mjs';

const { PrismaClient } = pkg;
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(ROOT, '.env') });

// Prisma 7 requires an explicit driver adapter — same construction as seed.mjs.
const url = new URL(process.env.DATABASE_URL);
const prisma = new PrismaClient({
  adapter: new PrismaMariaDb({
    host: url.hostname === 'localhost' ? '127.0.0.1' : url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.replace(/^\//, '')),
  }),
});

const permByKey = {};
let created = 0;
/** Keys that did not exist before THIS run — the only ones role backfill may hand out. */
const newKeys = new Set();
for (const [key, group] of PERMISSIONS) {
  const existing = await prisma.permission.findUnique({ where: { key } });
  if (!existing) {
    created++;
    newKeys.add(key);
  }
  permByKey[key] = await prisma.permission.upsert({
    where: { key },
    update: { group },
    create: { key, group },
  });
}

/** Link a role to a set of keys, counting only the links that were missing. */
const link = async (roleKey, keys) => {
  const role = await prisma.role.findUnique({ where: { key: roleKey } });
  if (!role) {
    console.warn(`  role "${roleKey}" not found — skipped`);
    return 0;
  }
  let added = 0;
  for (const k of keys) {
    const permissionId = permByKey[k]?.id;
    if (!permissionId) continue;
    const where = { roleId_permissionId: { roleId: role.id, permissionId } };
    if (!(await prisma.rolePermission.findUnique({ where }))) added++;
    await prisma.rolePermission.upsert({
      where,
      update: {},
      create: { roleId: role.id, permissionId },
    });
  }
  console.log(`  ${roleKey}: +${added} grant(s)`);
  return added;
};

console.log(`permissions: ${PERMISSIONS.length} declared, ${created} newly created`);
// The "holds every permission" role. It was keyed `super-admin` until the role
// catalogue split (roles.mjs) renamed it to `developer` and gave `super-admin`
// a capped grant set. Target whichever exists so this script keeps working
// before AND after `node scripts/sync-roles.mjs` has run on a given database.
const everythingRoleKey =
  (await prisma.role.findUnique({ where: { key: 'developer' } })) ? 'developer' : 'super-admin';
// Default: ADDITIVE ONLY. Developer and merchant receive just the keys created
// by this run, so a grant you removed from them in the dashboard stays removed.
// `--reset` is the one deliberate way to re-grant them everything:
//   node scripts/sync-permissions.mjs --reset
const RESET = process.argv.includes('--reset');
const everything = PERMISSIONS.map(([k]) => k);
const granted =
  (await link(everythingRoleKey, RESET ? everything : everything.filter((k) => newKeys.has(k)))) +
  (await link('merchant', RESET ? SELLER_PERMS : SELLER_PERMS.filter((k) => newKeys.has(k))));

/**
 * ADDITIVE role backfill — hands out ONLY the keys created by this run, and
 * never revokes or resets anything. A role edited in the dashboard keeps every
 * grant it has; it merely gains the new keys its built-in definition
 * (prisma/roles.mjs) contains, or that its old broad grant implied.
 *
 * LEGACY: a key that was split into finer ones. Any role (built-in OR custom)
 * holding the old key keeps the exact same power by receiving the new keys.
 */
const LEGACY = {
  'countries.manage': [
    'countries.create', 'countries.edit', 'countries.delete',
    'exchangeRates.manage', 'shippingLanes.manage',
  ],
};
let backfilled = 0;
if (newKeys.size > 0) {
  for (const role of ROLES) {
    const keys = role.permissions.filter((k) => newKeys.has(k));
    if (keys.length) backfilled += await link(role.key, keys);
  }
  for (const [oldKey, replacements] of Object.entries(LEGACY)) {
    const fresh = replacements.filter((k) => newKeys.has(k));
    if (!fresh.length) continue;
    const holders = await prisma.rolePermission.findMany({
      where: { permission: { key: oldKey } },
      select: { role: { select: { key: true } } },
    });
    for (const h of holders) backfilled += await link(h.role.key, fresh);
  }
}

await prisma.$disconnect();

// Effective permission sets are cached for 5 minutes under
// `authz:v{N}:perms:u{id}`. A grant that lands only in MySQL is a grant the
// sidebar ignores until that TTL expires; one INCR orphans the whole
// generation atomically (the cache registry's `version` strategy).
if (created > 0 || granted > 0 || backfilled > 0) {
  // Fail fast and disconnect on the failure path too, or ioredis keeps the
  // event loop alive retrying a dead Redis and the script never exits.
  const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
    maxRetriesPerRequest: 1,
    retryStrategy: () => null,
    lazyConnect: true,
  });
  redis.on('error', () => {});
  try {
    await redis.connect();
    console.log(`  bumped authz cache version -> ${await redis.incr('ver:authz')}`);
  } catch (e) {
    console.warn(`  could not bump authz cache (${e.message}); flush it manually.`);
  } finally {
    redis.disconnect();
  }
} else {
  console.log('  nothing changed — cache left alone');
}
