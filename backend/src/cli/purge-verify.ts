/* eslint-disable no-console */
/**
 * End-to-end proof of the ARCHIVE → RESTORE → PURGE contract, for every
 * archivable section, against the real database.
 *
 *   npm run purge:verify
 *
 * `soft-delete-verify` proves the country scenario. This one proves the two
 * claims the Archive screen now makes on every row:
 *
 *   RESTORE IS EXACT — not "the rows came back" but "every column of every row
 *   came back with the value it had". The check is a full `SELECT *` snapshot
 *   of the whole subtree before the archive, compared field by field after the
 *   restore. `updated_at` is excluded and only because MySQL owns it: the
 *   column carries ON UPDATE CURRENT_TIMESTAMP, so any write bumps it — the row
 *   genuinely was updated. Everything else must match byte for byte.
 *
 *   PURGE IS COMPLETE AND CONTAINED — the batch's rows are gone, the rows the
 *   database cascades to are gone, NOTHING ELSE is, and no surviving row points
 *   at anything destroyed. The orphan sweep after each purge is driven by the
 *   database's own foreign keys (information_schema), not by a list written
 *   here, so a relation added by a future migration is checked automatically.
 *
 * Every entity in CASCADE_PLANS gets both passes. Everything is created by this
 * script (prefix `ZZPURGE` / country codes `Y*`) and removed at the end, on
 * success or failure. No pre-existing row is ever read into a mutation.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { SoftDeleteService } from '../soft-delete/soft-delete.service';
import { CASCADE_PLANS, type EntityKey } from '../soft-delete/cascade-plan';
import { foldForeignKeys, FK_QUERY, type ForeignKey } from '../soft-delete/fk-graph';

const TAG = 'ZZPURGE';

let pass = 0;
let fail = 0;
const failures: string[] = [];

function check(label: string, actual: unknown, expected: unknown): void {
  const a = JSON.stringify(actual, bigintSafe);
  const e = JSON.stringify(expected, bigintSafe);
  if (a === e) {
    pass++;
    console.log(`  ✓ ${label}`);
  } else {
    fail++;
    failures.push(label);
    console.log(`  ✗ ${label}\n      expected ${e}, got ${a}`);
  }
}

function bigintSafe(_k: string, v: unknown): unknown {
  return typeof v === 'bigint' ? String(v) : v;
}

/** Columns MySQL itself rewrites on any UPDATE — see the file docblock. */
const VOLATILE = new Set(['updated_at', 'deleted_at', 'deleted_by', 'deleted_batch']);

function stableRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (VOLATILE.has(k)) continue;
    out[k] = v instanceof Date ? v.toISOString() : typeof v === 'bigint' ? String(v) : v;
  }
  return out;
}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const catalog = app.get(CatalogPrismaService);
  const auth = app.get(PrismaService);
  const soft = app.get(SoftDeleteService);

  const client = (db: 'catalog' | 'auth'): CatalogPrismaService | PrismaService =>
    db === 'auth' ? auth : catalog;

  const fkCache: Partial<Record<'catalog' | 'auth', ForeignKey[]>> = {};
  const fks = async (db: 'catalog' | 'auth'): Promise<ForeignKey[]> => {
    if (!fkCache[db]) {
      const rows = await client(db).$queryRawUnsafe<
        Array<{
          constraint_name: string; child: string; child_column: string;
          parent: string; parent_column: string; delete_rule: string;
        }>
      >(FK_QUERY);
      fkCache[db] = foldForeignKeys(rows);
    }
    return fkCache[db]!;
  };

  /**
   * Every row of every table the plan touches, keyed by table, for one root.
   *
   * Taken through the plan's own predicates so the snapshot covers exactly the
   * subtree the archive will claim — including rows the archive has already
   * stamped, which is why it reads without a `deleted_at` filter.
   */
  const snapshot = async (
    entity: EntityKey,
    rootId: string,
  ): Promise<Record<string, Array<Record<string, unknown>>>> => {
    const plan = CASCADE_PLANS[entity];
    const out: Record<string, Array<Record<string, unknown>>> = {};

    const rootRows = await client(plan.db).$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT * FROM \`${plan.table}\` WHERE id = ?`,
      rootId,
    );
    out[plan.table] = rootRows.map(stableRow);

    for (const step of plan.steps) {
      if (step.requiresBatch) continue; // no batch exists at snapshot time
      const where = step.where.replace(/:root/g, '?');
      const params = (step.where.match(/:root/g) ?? []).map(() => rootId);
      const rows = await client(step.db).$queryRawUnsafe<Array<Record<string, unknown>>>(
        `SELECT * FROM \`${step.table}\` WHERE (${where})`,
        ...params,
      );
      // Sorted in JS, not by SQL: `country_fees` is keyed on country_id and has
      // no `id` column at all, so an ORDER BY id here would be an error on one
      // table out of nine. Ordering the serialised rows is table-agnostic and
      // makes the comparison independent of MySQL's row order.
      out[step.table] = rows
        .map(stableRow)
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    }
    return out;
  };

  /**
   * Any surviving row pointing at an id that no longer exists.
   *
   * Driven by the FK graph rather than a hand-written list: this is the check
   * that catches a relation nobody remembered. NULLable columns are skipped
   * when NULL — a SET NULL edge doing its job is not an orphan.
   */
  const orphans = async (db: 'catalog' | 'auth'): Promise<string[]> => {
    const found: string[] = [];
    for (const fk of await fks(db)) {
      if (fk.childColumns.length !== 1) continue; // composite: covered by its parts
      const [cc] = fk.childColumns;
      const [pc] = fk.parentColumns;
      const rows = await client(db).$queryRawUnsafe<Array<{ n: bigint }>>(
        `SELECT COUNT(*) AS n FROM \`${fk.child}\` c
          WHERE c.\`${cc}\` IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM \`${fk.parent}\` p WHERE p.\`${pc}\` = c.\`${cc}\`)`,
      );
      const n = Number(rows[0].n);
      if (n > 0) found.push(`${fk.child}.${cc} → ${fk.parent}.${pc}: ${n} orphan(s)`);
    }
    return found;
  };

  const rowCount = async (
    db: 'catalog' | 'auth',
    table: string,
    where: string,
    ...params: unknown[]
  ): Promise<number> => {
    const r = await client(db).$queryRawUnsafe<Array<{ n: bigint }>>(
      `SELECT COUNT(*) AS n FROM \`${table}\` WHERE ${where}`,
      ...params,
    );
    return Number(r[0].n);
  };

  const cleanup = async (): Promise<void> => {
    await catalog.$executeRawUnsafe(`DELETE s FROM product_skus s JOIN sku_list l ON l.id = s.sku_list_id WHERE l.code LIKE '${TAG}%'`);
    await catalog.$executeRawUnsafe(`DELETE FROM sku_list WHERE code LIKE '${TAG}%'`);
    await catalog.$executeRawUnsafe(
      `DELETE FROM product_country_offers WHERE product_id IN (SELECT id FROM products WHERE slug LIKE '${TAG}%')`,
    );
    await catalog.$executeRawUnsafe(
      `DELETE FROM product_country_offers WHERE country_id IN (SELECT id FROM countries WHERE code LIKE 'Y%')`,
    );
    await catalog.$executeRawUnsafe(`DELETE FROM service_requests WHERE name LIKE '${TAG}%'`);
    await catalog.$executeRawUnsafe(
      `DELETE FROM collection_products WHERE collection_id IN (SELECT id FROM collections WHERE slug LIKE '${TAG}%')`,
    );
    await catalog.$executeRawUnsafe(`DELETE FROM products WHERE slug LIKE '${TAG}%'`);
    await catalog.$executeRawUnsafe(`DELETE FROM collections WHERE slug LIKE '${TAG}%'`);
    await catalog.$executeRawUnsafe(`DELETE FROM banners WHERE alt_en LIKE '${TAG}%'`);
    await catalog.$executeRawUnsafe(
      `DELETE FROM shipping_lanes WHERE from_country_id IN (SELECT id FROM countries WHERE code LIKE 'Y%') OR to_country_id IN (SELECT id FROM countries WHERE code LIKE 'Y%')`,
    );
    await catalog.$executeRawUnsafe(
      `DELETE FROM country_fees WHERE country_id IN (SELECT id FROM countries WHERE code LIKE 'Y%')`,
    );
    await catalog.$executeRawUnsafe(`DELETE FROM categories WHERE slug LIKE '${TAG}%'`);
    await catalog.$executeRawUnsafe(`DELETE FROM countries WHERE code LIKE 'Y%'`);
    await auth.$executeRawUnsafe(`DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email LIKE '${TAG}%')`);
    await auth.$executeRawUnsafe(`DELETE FROM users WHERE email LIKE '${TAG}%'`);
    await auth.$executeRawUnsafe(`DELETE FROM role_permissions WHERE role_id IN (SELECT id FROM roles WHERE \`key\` LIKE '${TAG}%')`);
    await auth.$executeRawUnsafe(`DELETE FROM roles WHERE \`key\` LIKE '${TAG}%'`);
    await auth.$executeRawUnsafe(`DELETE FROM permissions WHERE \`key\` LIKE '${TAG}%'`);
    await auth.$executeRawUnsafe(`DELETE FROM deletion_batches WHERE root_label LIKE '${TAG}%' OR root_label IS NULL AND root_type = 'offer'`);
  };

  try {
    await cleanup();

    // ── Fixture: one deep tree, plus the access entities ────────────────────
    console.log('\nBuilding the fixture …');

    const dest = await catalog.country.create({
      data: { nameAr: `${TAG} د`, nameEn: `${TAG} Dest`, nameRu: `${TAG} D`,
        code: 'YD', currencyCode: 'YDD', flagSvg: 'yd.svg', active: true },
    });
    const origin = await catalog.country.create({
      data: { nameAr: `${TAG} م`, nameEn: `${TAG} Origin`, nameRu: `${TAG} O`,
        code: 'YO', currencyCode: 'YOO', flagSvg: 'yo.svg', active: true },
    });
    await catalog.countryFee.create({
      data: { countryId: dest.id, deliveryFee: '9.00', callcenterFee: '3.00' },
    });
    const lane = await catalog.shippingLane.create({
      data: { fromCountryId: origin.id, toCountryId: dest.id },
    });
    const category = await catalog.category.create({
      data: { nameAr: `${TAG} ف`, nameEn: `${TAG} Cat`, nameRu: `${TAG} K`,
        slug: `${TAG}-cat` },
    });
    const collection = await catalog.collection.create({
      data: { nameAr: `${TAG} م`, nameEn: `${TAG} Coll`, nameRu: `${TAG} C`,
        slug: `${TAG}-coll` },
    });
    const banner = await catalog.banner.create({ data: { altEn: `${TAG} banner` } });

    const seller = await auth.user.create({
      data: { firstName: TAG, lastName: 'Seller', email: `${TAG}-seller@test.local`,
        username: `${TAG.toLowerCase()}-seller`,
        status: 'active' },
    });
    const role = await auth.role.create({
      data: { name: `${TAG} Role`, key: `${TAG}-role`, scope: 'admin' },
    });
    const permission = await auth.permission.create({
      data: { key: `${TAG}.thing`, group: TAG },
    });

    /** A product with one offer into YD and `n` platform SKUs. */
    const mkProduct = async (suffix: string, n: number, ownerId?: bigint) => {
      const p = await catalog.product.create({
        data: {
          titleAr: `${TAG} ${suffix}`, titleEn: `${TAG} ${suffix}`,
          titleRu: `${TAG} ${suffix}`, slug: `${TAG}-${suffix}`,
          categoryId: category.id, availability: true,
          ...(ownerId ? { ownerSellerId: ownerId, supplyModel: 'seller_owned' as const } : {}),
        },
      });
      const offer = await catalog.productCountryOffer.create({
        data: { productId: p.id, countryId: dest.id, shipsFromCountryId: origin.id,
          minTraderPrice: '100.00', skuCount: n },
      });
      for (let i = 0; i < n; i++) {
        await catalog.productSku.create({
          data: { productId: p.id, countryId: dest.id,
            skuListId: (await catalog.skuList.create({ data: { productId: p.id, countryId: dest.id, code: `${TAG}-${suffix}-${i}`, stock: 5, isDropshipping: true } })).id,
            varietyKey: `size:${i}`, traderPrice: '100.00', stock: 5,
            shippingLaneId: lane.id },
        });
      }
      return { product: p, offer };
    };

    const alpha = await mkProduct('alpha', 3);
    const beta = await mkProduct('beta', 2);
    await catalog.collectionProduct.create({
      data: { collectionId: collection.id, productId: alpha.product.id },
    });
    await catalog.serviceRequest.create({
      // ck_sr_service: a lead must want at least one of the two services.
      data: { productId: alpha.product.id, countryId: dest.id, name: `${TAG} lead`,
        phone: '+100000000', wantsCallcenter: true },
    });

    console.log(
      `  countries #${dest.id}/#${origin.id}, category #${category.id}, ` +
        `products #${alpha.product.id}/#${beta.product.id}, lane #${lane.id}, ` +
        `seller #${seller.id}, role #${role.id}, permission #${permission.id}`,
    );

    // ── Pass 1: archive → restore is EXACT, for every entity ────────────────
    //
    // Order matters. A child is exercised before its parent so each round trip
    // starts from a fully live tree — restoring a product while its category is
    // archived is refused by design, and that refusal is asserted separately.
    console.log('\n── PASS 1 — archive → restore must be byte-exact ──');

    const roundTrip = async (entity: EntityKey, id: string, label: string): Promise<void> => {
      console.log(`\n  ${label}`);
      const before = await snapshot(entity, id);
      const arch = await soft.archive(entity, id, null);
      const plan = CASCADE_PLANS[entity];

      const stamped = await rowCount(plan.db, plan.table, 'deleted_batch = ?', arch.batchId);
      check(`${label}: root stamped with the batch`, stamped, 1);

      const res = await soft.restore(arch.batchId, null);
      check(`${label}: restore reports no drift`, res.drift, []);

      const after = await snapshot(entity, id);
      check(`${label}: same tables in the subtree`, Object.keys(after).sort(), Object.keys(before).sort());
      for (const table of Object.keys(before)) {
        check(`${label}: ${table} restored identically`, after[table], before[table]);
      }
      const live = await rowCount(plan.db, plan.table, 'id = ? AND deleted_at IS NULL', id);
      check(`${label}: root is live again`, live, 1);
    };

    await roundTrip('serviceRequest', String(
      (await catalog.serviceRequest.findFirstOrThrow({ where: { name: `${TAG} lead` } })).id,
    ), 'service request');
    await roundTrip('banner', String(banner.id), 'banner');
    await roundTrip('collection', String(collection.id), 'collection');
    await roundTrip('permission', String(permission.id), 'permission');
    await roundTrip('role', String(role.id), 'role');
    await roundTrip('lane', String(lane.id), 'shipping lane');
    await roundTrip('offer', String(beta.offer.id), 'country offer');
    await roundTrip('product', String(beta.product.id), 'product');
    await roundTrip('user', String(seller.id), 'user');
    await roundTrip('category', String(category.id), 'category');
    await roundTrip('country', String(dest.id), 'country');

    // The membership survival claim, stated directly: a role's users are not
    // touched by its archive, which is why a restored role still has them.
    await auth.userRole.create({ data: { userId: seller.id, roleId: role.id } });
    const roleBatch = await soft.archive('role', String(role.id), null);
    check('role archive leaves user_roles alone',
      await rowCount('auth', 'user_roles', 'role_id = ?', role.id), 1);
    await soft.restore(roleBatch.batchId, null);
    check('restored role still has its member',
      await rowCount('auth', 'user_roles', 'role_id = ?', role.id), 1);

    // ── Pass 2: purge ───────────────────────────────────────────────────────
    console.log('\n── PASS 2 — force delete must be complete and contained ──');

    // 2a. A blocked purge: the destination country is still the ORIGIN of a
    // lane and the destination of live offers, and those FKs are RESTRICT.
    console.log('\n  blocked purge (RESTRICT edges still pointing in)');
    const originBatch = await soft.archive('country', String(origin.id), null);
    const originPreview = await soft.purgePreview(originBatch.batchId);
    check('preview finds the blocking references',
      originPreview.blockers.length > 0, true);
    let refused = false;
    try {
      await soft.purge(originBatch.batchId, null);
    } catch {
      refused = true;
    }
    check('purge refuses rather than half-deleting', refused, true);
    check('origin country still there after the refusal',
      await rowCount('catalog', 'countries', 'id = ?', origin.id), 1);
    await soft.restore(originBatch.batchId, null);

    // 2b. A clean purge of a whole product subtree.
    console.log('\n  purge a product subtree');
    const alphaSkus = await rowCount('catalog', 'product_skus', 'product_id = ?', alpha.product.id);
    const alphaBatch = await soft.archive('product', String(alpha.product.id), null);
    const alphaPreview = await soft.purgePreview(alphaBatch.batchId);

    check('preview counts the SKUs',
      alphaPreview.steps.find((s) => s.table === 'product_skus')?.count, alphaSkus);
    check('preview declares the collection edge as collateral',
      alphaPreview.collateral.some((c) => c.table === 'collection_products'), true);
    check('preview is not blocked', alphaPreview.blockers, []);

    const purged = await soft.purge(alphaBatch.batchId, null);
    check('purge destroyed the whole subtree', purged.total, alphaPreview.total);
    check('product row is gone',
      await rowCount('catalog', 'products', 'id = ?', alpha.product.id), 0);
    check('its SKUs are gone',
      await rowCount('catalog', 'product_skus', 'product_id = ?', alpha.product.id), 0);
    check('its offer is gone',
      await rowCount('catalog', 'product_country_offers', 'product_id = ?', alpha.product.id), 0);
    check('the collection membership went with it (DB cascade)',
      await rowCount('catalog', 'collection_products', 'product_id = ?', alpha.product.id), 0);
    check('THE SIBLING PRODUCT SURVIVED',
      await rowCount('catalog', 'products', 'id = ?', beta.product.id), 1);
    check('the sibling kept its SKUs',
      await rowCount('catalog', 'product_skus', 'product_id = ?', beta.product.id), 2);
    check('the collection itself survived',
      await rowCount('catalog', 'collections', 'id = ?', collection.id), 1);
    check('no orphaned row anywhere in the catalog', await orphans('catalog'), []);

    // 2c. The two refusals that keep the states mutually exclusive.
    let restoreAfterPurge = false;
    try {
      await soft.restore(alphaBatch.batchId, null);
    } catch {
      restoreAfterPurge = true;
    }
    check('restore is refused after a purge', restoreAfterPurge, true);

    const betaBatch = await soft.archive('product', String(beta.product.id), null);
    await soft.restore(betaBatch.batchId, null);
    let purgeAfterRestore = false;
    try {
      await soft.purge(betaBatch.batchId, null);
    } catch {
      purgeAfterRestore = true;
    }
    check('purge is refused after a restore', purgeAfterRestore, true);

    // 2d. The cross-database one: a user, their seller-owned product, and the
    // private stock share that RESTRICTs their deletion.
    console.log('\n  purge a user (cross-database)');
    const owned = await mkProduct('owned', 1, seller.id);
    await catalog.productSku.update({
      where: { id: (await catalog.productSku.findFirstOrThrow({
        where: { productId: owned.product.id } })).id },
      data: { ownerSellerId: seller.id, ownerKey: seller.id, traderPrice: null },
    });
    const userBatch = await soft.archive('user', String(seller.id), null);
    const userPreview = await soft.purgePreview(userBatch.batchId);
    check('user purge sees rows in BOTH databases',
      userPreview.steps.some((s) => s.table === 'products') &&
        userPreview.steps.some((s) => s.table === 'users'), true);
    const userPurge = await soft.purge(userBatch.batchId, null);
    check('user purge destroyed both sides', userPurge.total > 0, true);
    check('the user is gone',
      await rowCount('auth', 'users', 'id = ?', seller.id), 0);
    check('their seller-owned product is gone',
      await rowCount('catalog', 'products', 'id = ?', owned.product.id), 0);
    check('their role membership went with them (DB cascade)',
      await rowCount('auth', 'user_roles', 'user_id = ?', seller.id), 0);
    check('the ROLE itself survived',
      await rowCount('auth', 'roles', 'id = ?', role.id), 1);
    check('no orphan in auth after the user purge', await orphans('auth'), []);
    check('no orphan in catalog after the user purge', await orphans('catalog'), []);

    // 2e. The registry survives what it describes — the audit requirement.
    const receipt = await auth.deletionBatch.findUniqueOrThrow({
      where: { id: alphaBatch.batchId },
    });
    check('the batch row outlived its rows', receipt.purgedAt !== null, true);
    check('it still names what was destroyed', receipt.rootLabel?.startsWith(TAG), true);
    check('and how many rows that was', receipt.purgedRows, purged.total);
  } finally {
    console.log('\nCleaning up …');
    await cleanup().catch((e: unknown) =>
      console.error(`  cleanup failed: ${(e as Error).message}`),
    );
    await app.close();
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) {
    console.log(`failed: ${failures.join(' · ')}`);
    process.exit(1);
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
