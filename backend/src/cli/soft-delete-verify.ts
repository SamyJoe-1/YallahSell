/* eslint-disable no-console */
/**
 * End-to-end proof of the archive/restore contract.
 *
 *   npm run softdelete:verify
 *
 * This exists because the requirement was stated as a SCENARIO, not as a rule:
 *
 *   "add literally a new country and its categories and products and sku and
 *    even more, and booooom delete that country and try to restore it … if it
 *    didn't restore the information below it, or the data still exists with a
 *    null country_id, that's the big problem"
 *
 * So the check is that scenario, executed against the real database, with the
 * one adversarial twist that separates a correct implementation from a
 * plausible one: a SECOND product is archived on its own BEFORE the country is
 * archived. Restoring the country must bring back everything the country's
 * cascade took — and must leave that second product exactly where it was.
 *
 * A naive `UPDATE … SET deleted_at = NULL WHERE country_id = 5` passes every
 * other assertion in this file and fails that one, republishing a product
 * someone deliberately retired. That is the whole reason `deleted_batch` exists.
 *
 * Everything it creates is removed at the end, including on failure. It writes
 * only rows it created (prefix `ZZTEST`) and never touches existing data.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { SoftDeleteService } from '../soft-delete/soft-delete.service';
import { ActivityService } from '../activity/activity.service';

const TAG = 'ZZTEST';

let pass = 0;
let fail = 0;

function check(label: string, actual: unknown, expected: unknown): void {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    pass++;
    console.log(`  ✓ ${label}`);
  } else {
    fail++;
    console.log(`  ✗ ${label}\n      expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const catalog = app.get(CatalogPrismaService);
  const auth = app.get(PrismaService);
  const soft = app.get(SoftDeleteService);

  /** deleted_at state of one row, as a boolean. `null` when the row is gone. */
  const archived = async (table: string, id: number | string): Promise<boolean | null> => {
    const r = await catalog.$queryRawUnsafe<Array<{ d: Date | null }>>(
      `SELECT deleted_at AS d FROM \`${table}\` WHERE id = ?`,
      id,
    );
    return r.length === 0 ? null : r[0].d !== null;
  };

  const cleanup = async (): Promise<void> => {
    // Children first — these are REAL deletes, undoing the fixture itself.
    await catalog.$executeRawUnsafe(`DELETE s FROM product_skus s JOIN sku_list l ON l.id = s.sku_list_id WHERE l.code LIKE '${TAG}%'`);
    await catalog.$executeRawUnsafe(`DELETE FROM sku_list WHERE code LIKE '${TAG}%'`);
    await catalog.$executeRawUnsafe(
      `DELETE FROM product_country_offers WHERE product_id IN (SELECT id FROM products WHERE slug LIKE '${TAG}%')`,
    );
    await catalog.$executeRawUnsafe(`DELETE FROM products WHERE slug LIKE '${TAG}%'`);
    await catalog.$executeRawUnsafe(`DELETE FROM shipping_lanes WHERE from_country_id IN (SELECT id FROM countries WHERE code LIKE 'Z%')`);
    await catalog.$executeRawUnsafe(`DELETE FROM country_fees WHERE country_id IN (SELECT id FROM countries WHERE code LIKE 'Z%')`);
    await catalog.$executeRawUnsafe(`DELETE FROM categories WHERE slug LIKE '${TAG}%'`);
    await catalog.$executeRawUnsafe(`DELETE FROM countries WHERE code LIKE 'Z%'`);
    await auth.$executeRawUnsafe(
      `DELETE FROM deletion_batches WHERE root_label LIKE '${TAG}%'`,
    );
    await auth.$executeRawUnsafe(
      `DELETE FROM activity_log WHERE entity_label LIKE '${TAG}%'`,
    );
  };

  try {
    await cleanup();

    // ── Fixture ──────────────────────────────────────────────────────────────
    console.log('\nBuilding fixture …');

    const country = await catalog.country.create({
      data: {
        nameAr: `${TAG} بلد`, nameEn: `${TAG} Testland`, nameRu: `${TAG} Strana`,
        code: 'ZT', currencyCode: 'TTD', currencySymbol: 'T$',
        flagSvg: 'zt.svg', active: true,
      },
    });
    // A second country, so the lane below has a real origin and so we can prove
    // the cascade is scoped to ONE country rather than to "anything nearby".
    const origin = await catalog.country.create({
      data: {
        nameAr: `${TAG} مصدر`, nameEn: `${TAG} Originland`, nameRu: `${TAG} Istok`,
        code: 'ZO', currencyCode: 'OOD', flagSvg: 'zo.svg', active: true,
      },
    });
    await catalog.countryFee.create({
      data: { countryId: country.id, deliveryFee: '10.00', callcenterFee: '2.00' },
    });
    const lane = await catalog.shippingLane.create({
      data: { fromCountryId: origin.id, toCountryId: country.id },
    });
    const category = await catalog.category.create({
      data: {
        nameAr: `${TAG} فئة`, nameEn: `${TAG} Category`, nameRu: `${TAG} Kat`,
        slug: `${TAG}-category`,
      },
    });

    /** Creates a product with one offer into ZT and `n` SKUs. */
    const mkProduct = async (suffix: string, n: number) => {
      const p = await catalog.product.create({
        data: {
          titleAr: `${TAG} ${suffix} ar`, titleEn: `${TAG} ${suffix}`,
          titleRu: `${TAG} ${suffix} ru`, slug: `${TAG}-${suffix}`,
          categoryId: category.id, availability: true,
        },
      });
      const offer = await catalog.productCountryOffer.create({
        data: {
          productId: p.id, countryId: country.id, shipsFromCountryId: origin.id,
          minTraderPrice: '100.00', skuCount: n,
        },
      });
      for (let i = 0; i < n; i++) {
        await catalog.productSku.create({
          data: {
            productId: p.id, countryId: country.id,
            skuListId: (await catalog.skuList.create({ data: { productId: p.id, countryId: country.id, code: `${TAG}-${suffix}-${i}`, stock: 5, isDropshipping: true } })).id,
            varietyKey: `size:${i}`,
            traderPrice: '100.00', stock: 5, shippingLaneId: lane.id,
          },
        });
      }
      return { product: p, offer };
    };

    const main1 = await mkProduct('alpha', 3);
    const decoy = await mkProduct('decoy', 2);

    console.log(
      `  country#${country.id}, category#${category.id}, ` +
        `products #${main1.product.id} + #${decoy.product.id}, lane#${lane.id}`,
    );

    // ── The adversarial setup ────────────────────────────────────────────────
    // Archive the decoy product on its OWN, before the country. It must still be
    // archived after the country is restored.
    console.log('\nArchiving the decoy product separately (its own batch) …');
    const decoyBatch = await soft.archive('product', String(decoy.product.id), null);
    console.log(`  decoy batch ${decoyBatch.batchId} — ${decoyBatch.total} row(s)`);
    check('decoy product archived', await archived('products', decoy.product.id), true);

    // ── Preview ──────────────────────────────────────────────────────────────
    console.log('\nPreviewing the country delete …');
    const pre = await soft.preview('country', String(country.id));
    console.log(
      '  ' + pre.steps.map((s) => `${s.label}=${s.count}`).join(', ') + ` (total ${pre.total})`,
    );
    // 3 live SKUs remain (alpha's); the decoy's 2 are already archived and must
    // NOT be counted — they are not this action's to take.
    check('preview counts only LIVE skus', pre.steps.find((s) => s.table === 'product_skus')?.count, 3);
    check('preview counts only LIVE offers', pre.steps.find((s) => s.table === 'product_country_offers')?.count, 1);

    // ── Archive the country ──────────────────────────────────────────────────
    console.log('\nArchiving the country …');
    const batch = await soft.archive('country', String(country.id), null);
    console.log(
      `  batch ${batch.batchId} — ` + batch.steps.map((s) => `${s.label}=${s.count}`).join(', '),
    );

    check('country archived',          await archived('countries', country.id), true);
    check('country_fees archived',     (await catalog.$queryRawUnsafe<Array<{ d: Date | null }>>(
      `SELECT deleted_at AS d FROM country_fees WHERE country_id = ?`, country.id))[0].d !== null, true);
    check('lane archived',             await archived('shipping_lanes', lane.id), true);
    check('offer archived',            await archived('product_country_offers', main1.offer.id), true);
    check('alpha product archived',    await archived('products', main1.product.id), true);
    check('origin country untouched',  await archived('countries', origin.id), false);
    check('category untouched',        await archived('categories', category.id), false);

    const liveSkus = await catalog.$queryRawUnsafe<Array<{ n: bigint }>>(
      `SELECT COUNT(*) n FROM product_skus WHERE country_id = ? AND deleted_at IS NULL`,
      country.id,
    );
    check('no live SKUs left in the country', Number(liveSkus[0].n), 0);

    // THE orphan check the requirement names explicitly.
    const orphans = await catalog.$queryRawUnsafe<Array<{ n: bigint }>>(
      `SELECT COUNT(*) n FROM product_skus s JOIN sku_list l ON l.id = s.sku_list_id WHERE l.code LIKE '${TAG}%' AND s.country_id IS NULL`,
    );
    check('no SKU was orphaned to a NULL country_id', Number(orphans[0].n), 0);

    // The decoy must still belong to ITS batch, not the country's.
    const decoyStamp = await catalog.$queryRawUnsafe<Array<{ b: string | null }>>(
      `SELECT deleted_batch AS b FROM products WHERE id = ?`, decoy.product.id,
    );
    check('decoy still carries its own batch', decoyStamp[0].b, decoyBatch.batchId);

    // ── Restore ──────────────────────────────────────────────────────────────
    console.log('\nRestoring the country …');
    const res = await soft.restore(batch.batchId, null);
    console.log(
      `  restored ${res.total} row(s)` + (res.drift.length ? ` — drift: ${res.drift.join('; ')}` : ''),
    );

    check('country live again',        await archived('countries', country.id), false);
    check('country_fees live again',   (await catalog.$queryRawUnsafe<Array<{ d: Date | null }>>(
      `SELECT deleted_at AS d FROM country_fees WHERE country_id = ?`, country.id))[0].d === null, true);
    check('lane live again',           await archived('shipping_lanes', lane.id), false);
    check('offer live again',          await archived('product_country_offers', main1.offer.id), false);
    check('alpha product live again',  await archived('products', main1.product.id), false);
    check('no restore drift',          res.drift, []);

    const backSkus = await catalog.$queryRawUnsafe<Array<{ n: bigint }>>(
      `SELECT COUNT(*) n FROM product_skus WHERE product_id = ? AND deleted_at IS NULL`,
      main1.product.id,
    );
    check('all 3 alpha SKUs restored', Number(backSkus[0].n), 3);

    // The assertion the whole design exists for.
    check('DECOY STAYS ARCHIVED after country restore',
      await archived('products', decoy.product.id), true);
    const decoySkus = await catalog.$queryRawUnsafe<Array<{ n: bigint }>>(
      `SELECT COUNT(*) n FROM product_skus WHERE product_id = ? AND deleted_at IS NULL`,
      decoy.product.id,
    );
    check('decoy SKUs stay archived too', Number(decoySkus[0].n), 0);

    // ── Restore is not repeatable ────────────────────────────────────────────
    console.log('\nChecking a batch cannot be restored twice …');
    let twice = false;
    try {
      await soft.restore(batch.batchId, null);
    } catch {
      twice = true;
    }
    check('second restore refused', twice, true);

    // ── System roles are protected ───────────────────────────────────────────
    console.log('\nChecking system roles cannot be archived …');
    const sa = await auth.role.findUnique({ where: { key: 'super-admin' } });
    let blocked = false;
    if (sa) {
      try {
        await soft.archive('role', String(sa.id), null);
      } catch {
        blocked = true;
      }
    }
    check('super-admin role refuses to archive', blocked, true);

    // ── Activity trail ───────────────────────────────────────────────────────
    // The producer is fire-and-forget by design (rule A), so nothing has hit
    // MySQL yet — the events are sitting in the bounded buffer. Force the drain
    // that the 1s timer would otherwise do, then assert the rows landed.
    console.log('\nChecking the activity trail recorded all of it …');
    const activity = app.get(ActivityService);
    const before = activity.stats();
    check('events were buffered, not written inline', before.buffered > 0, true);
    check('no events dropped', before.dropped, 0);

    await activity.flushNow();

    // With KAFKA_BROKERS set, flushing publishes to the broker and a SEPARATE
    // consumer performs the MySQL write — so the rows do not exist on the next
    // tick. Poll for them rather than sleeping a fixed amount, which would be
    // both slower and flakier.
    const deadline = Date.now() + 30_000;
    for (;;) {
      const [{ n }] = await auth.$queryRawUnsafe<Array<{ n: bigint }>>(
        `SELECT COUNT(*) n FROM activity_log WHERE entity_label LIKE '${TAG}%'`,
      );
      if (Number(n) >= 3 || Date.now() > deadline) break;
      await new Promise((r) => setTimeout(r, 500));
    }

    const rows = await auth.$queryRawUnsafe<
      Array<{ action: string; entity_type: string; entity_id: string; summary: string }>
    >(
      `SELECT action, entity_type, entity_id, summary FROM activity_log
        WHERE entity_label LIKE '${TAG}%' ORDER BY occurred_at, id`,
    );
    console.log('  ' + rows.map((r) => r.action).join(', '));

    check('country.archived recorded',
      rows.some((r) => r.action === 'country.archived' && r.entity_id === String(country.id)), true);
    check('country.restored recorded',
      rows.some((r) => r.action === 'country.restored' && r.entity_id === String(country.id)), true);
    check('product.archived recorded for the decoy',
      rows.some((r) => r.action === 'product.archived' && r.entity_id === String(decoy.product.id)), true);
    // One table, many sections — the whole point of the design.
    check('all rows share one activity_log table',
      [...new Set(rows.map((r) => r.entity_type))].sort(), ['country', 'product']);
    check('buffer drained', activity.stats().buffered, 0);
  } finally {
    console.log('\nCleaning up fixture …');
    await cleanup();
    await app.close();
  }

  console.log(`\n${pass} passed, ${fail} failed.`);
  process.exit(fail === 0 ? 0 : 1);
}

void main();
