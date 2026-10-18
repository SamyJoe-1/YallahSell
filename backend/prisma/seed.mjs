import 'dotenv/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import pkg from '@prisma/client';
import argon2 from 'argon2';
import { PERMISSIONS } from './permissions.mjs';
import { ROLES, ROLE_RENAMES } from './roles.mjs';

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


async function main() {
  // Permissions
  const permByKey = {};
  for (const [key, group] of PERMISSIONS) {
    permByKey[key] = await prisma.permission.upsert({
      where: { key }, update: { group }, create: { key, group },
    });
  }

  // Role -> permission links. Additive: seeds a grant, never revokes one.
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

  // ── Roles ─────────────────────────────────────────────────────────────────
  // The whole built-in catalogue lives in `roles.mjs` (grants derived from the
  // permission vocabulary). Legacy key renames run FIRST so a rename keeps the
  // existing row and every `user_roles` membership on it:
  //   super-admin -> developer  (the old "holds everything" role)
  //   seller      -> merchant   (the historical signup key)
  // A NEW, capped `super-admin` is then created by the upsert loop below.
  for (const [from, to] of ROLE_RENAMES) {
    if (from === to) continue;
    const legacy = await prisma.role.findUnique({ where: { key: from } });
    if (!legacy) continue;
    if (await prisma.role.findUnique({ where: { key: to } })) continue;
    await prisma.role.update({ where: { id: legacy.id }, data: { key: to } });
    console.log(`Renamed role "${from}" -> "${to}" (id ${legacy.id}, members preserved).`);
  }

  const roleByKey = {};
  for (const def of ROLES) {
    roleByKey[def.key] = await prisma.role.upsert({
      where: { key: def.key },
      update: {
        name: def.name,
        scope: def.scope,
        description: def.description,
        isSystem: true,
      },
      create: {
        key: def.key,
        name: def.name,
        scope: def.scope,
        description: def.description,
        isSystem: true,
      },
    });
    await linkRolePerms(roleByKey[def.key].id, def.permissions);
  }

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
    const user = await prisma.user.upsert({
      where: { email },
      update: { roleId, status: 'active', emailVerifiedAt: new Date() },
      create: {
        firstName: first, lastName: last, email, password: hash,
        // The handle is NOT NULL and unique; the email's local part is the same
        // derivation the migration and the register flow use.
        username: email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, ''),
        status: 'active', emailVerifiedAt: new Date(), twoFactorEmail: false,
        countryCode: 'MA', roleId,
      },
    });
    // Permissions resolve from user_roles, not the users.role_id pointer (see
    // AuthzService.loadEffectivePermissions). Without this membership row the
    // account shows its role label but holds zero permissions.
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId } },
      update: {},
      create: { userId: user.id, roleId },
    });
    return user;
  };
  await mkUser('admin@clickshare.store', 'Admin', 'User', roleByKey['developer'].id, 'Admin@12345');
  await mkUser('seller@clickshare.store', 'Demo', 'Seller', roleByKey['merchant'].id, 'Seller@12345');

  const counts = {
    permissions: await prisma.permission.count(),
    roles: await prisma.role.count(),
    users: await prisma.user.count(),
  };
  console.log('Seed complete:', counts);
  console.log('Login: admin@clickshare.store / Admin@12345  (developer, 2FA off)');
  console.log('Login: seller@clickshare.store / Seller@12345 (merchant, 2FA off)');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
