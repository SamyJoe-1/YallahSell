/**
 * Create the platform's built-in roles on an already-seeded database, and
 * backfill any grants they are missing — WITHOUT running the full seed (which
 * also rewrites every demo-user password hash).
 *
 * This is the role-half twin of `scripts/sync-permissions.mjs`. It is what you
 * run after deploying a change to `prisma/roles.mjs`.
 *
 * WHAT IT DOES
 * ────────────
 *   1. Upserts every permission key (so the script is self-sufficient — same
 *      first step as sync-permissions.mjs).
 *   2. Applies `ROLE_RENAMES` (super-admin -> developer, seller -> merchant),
 *      but only when the old row exists and the new key is free. A rename keeps
 *      the row id, so every `user_roles` membership and every `users.role_id`
 *      pointer follows automatically.
 *   3. For every role in `ROLES`: creates it if absent, then adds only the
 *      grants it does not already have.
 *
 * WHAT IT DOES NOT DO — on purpose
 * ────────────────────────────────
 *   - It NEVER revokes. If `roles.mjs` no longer lists a key the DB row still
 *     has, the row keeps it. Same rule as sync-permissions.mjs: an admin who
 *     has deliberately tuned a role should not have this script undo it. Use
 *     the Roles screen to remove a grant.
 *   - It does NOT rewrite an existing role's name / scope / description. Only
 *     `seed.mjs` (the fresh-install authority) does that.
 *
 * Idempotent. Re-running changes nothing and reports zero new grants.
 *
 *   node scripts/sync-roles.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import pkg from '@prisma/client';
import Redis from 'ioredis';
import { PERMISSIONS } from '../prisma/permissions.mjs';
import { ROLES, ROLE_RENAMES } from '../prisma/roles.mjs';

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

// ── 1. Permission vocabulary ───────────────────────────────────────────────
const permByKey = {};
let permsCreated = 0;
for (const [key, group] of PERMISSIONS) {
  if (!(await prisma.permission.findUnique({ where: { key } }))) permsCreated++;
  permByKey[key] = await prisma.permission.upsert({
    where: { key },
    update: { group },
    create: { key, group },
  });
}
console.log(`permissions: ${PERMISSIONS.length} declared, ${permsCreated} newly created`);

// ── 2. Legacy key renames (before any upsert) ──────────────────────────────
for (const [from, to] of ROLE_RENAMES) {
  if (from === to) continue;
  const legacy = await prisma.role.findUnique({ where: { key: from } });
  if (!legacy) continue;
  const taken = await prisma.role.findUnique({ where: { key: to } });
  if (taken) {
    console.warn(`  rename ${from} -> ${to} skipped: key "${to}" already exists`);
    continue;
  }
  await prisma.role.update({ where: { id: legacy.id }, data: { key: to } });
  console.log(`  renamed role "${from}" -> "${to}" (id ${legacy.id}, members preserved)`);
}

// After a rename the row still carries its OLD name / scope / description — the
// key changed, the label did not. Normalise the descriptive fields of every
// rename TARGET to its `roles.mjs` definition (grants are left alone). Runs
// whether the rename happened this pass or a previous one, so a half-migrated
// database (key already `developer`, name still "Super Admin") self-heals.
for (const [, to] of ROLE_RENAMES) {
  const def = ROLES.find((r) => r.key === to);
  const row = def && (await prisma.role.findUnique({ where: { key: to } }));
  if (!row) continue;
  if (row.name !== def.name || row.scope !== def.scope || row.description !== def.description) {
    await prisma.role.update({
      where: { id: row.id },
      data: { name: def.name, scope: def.scope, description: def.description },
    });
    console.log(`  normalised label of "${to}" -> "${def.name}"`);
  }
}

// ── 3. Roles + additive grant backfill ─────────────────────────────────────
let rolesCreated = 0;
let grantsAdded = 0;

for (const def of ROLES) {
  let role = await prisma.role.findUnique({ where: { key: def.key } });
  if (!role) {
    role = await prisma.role.create({
      data: {
        key: def.key,
        name: def.name,
        scope: def.scope,
        description: def.description,
        isSystem: true,
      },
    });
    rolesCreated++;
    console.log(`  created role "${def.key}" (${def.permissions.length} grants to link)`);
  }

  let added = 0;
  for (const k of def.permissions) {
    const permissionId = permByKey[k]?.id;
    if (!permissionId) continue; // typo already caught by roles.mjs, belt-and-braces
    const where = { roleId_permissionId: { roleId: role.id, permissionId } };
    if (!(await prisma.rolePermission.findUnique({ where }))) {
      await prisma.rolePermission.create({ data: { roleId: role.id, permissionId } });
      added++;
    }
  }
  if (added) console.log(`  ${def.key}: +${added} grant(s)`);
  grantsAdded += added;
}

console.log(
  `roles: ${ROLES.length} declared, ${rolesCreated} newly created, ${grantsAdded} grant(s) added`,
);

await prisma.$disconnect();

// ── 4. Bump the authz cache generation if anything moved ───────────────────
// Effective permission sets are cached under `authz:v{N}:perms:u{id}` (TTL
// 24h). A grant that lands only in MySQL is invisible to the sidebar and the
// guards until that TTL expires; one INCR orphans the whole generation
// atomically (CacheService's `version` strategy).
if (permsCreated > 0 || rolesCreated > 0 || grantsAdded > 0) {
  // Fail fast and QUIT on the failure path too — otherwise ioredis keeps the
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
    console.warn(
      `  could not bump authz cache (${e.message}); run \`npm run cache:flush\` once Redis is up.`,
    );
  } finally {
    redis.disconnect();
  }
} else {
  console.log('  nothing changed — cache left alone');
}
