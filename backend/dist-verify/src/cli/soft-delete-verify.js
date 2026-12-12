"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const prisma_service_1 = require("../prisma/prisma.service");
const soft_delete_service_1 = require("../soft-delete/soft-delete.service");
const activity_service_1 = require("../activity/activity.service");
const TAG = 'ZZTEST';
let pass = 0;
let fail = 0;
function check(label, actual, expected) {
    const ok = JSON.stringify(actual) === JSON.stringify(expected);
    if (ok) {
        pass++;
        console.log(`  ✓ ${label}`);
    }
    else {
        fail++;
        console.log(`  ✗ ${label}\n      expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    }
}
async function main() {
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, {
        logger: ['error', 'warn'],
    });
    const catalog = app.get(catalog_prisma_service_1.CatalogPrismaService);
    const auth = app.get(prisma_service_1.PrismaService);
    const soft = app.get(soft_delete_service_1.SoftDeleteService);
    const archived = async (table, id) => {
        const r = await catalog.$queryRawUnsafe(`SELECT deleted_at AS d FROM \`${table}\` WHERE id = ?`, id);
        return r.length === 0 ? null : r[0].d !== null;
    };
    const cleanup = async () => {
        await catalog.$executeRawUnsafe(`DELETE s FROM product_skus s JOIN sku_list l ON l.id = s.sku_list_id WHERE l.code LIKE '${TAG}%'`);
        await catalog.$executeRawUnsafe(`DELETE FROM sku_list WHERE code LIKE '${TAG}%'`);
        await catalog.$executeRawUnsafe(`DELETE FROM product_country_offers WHERE product_id IN (SELECT id FROM products WHERE slug LIKE '${TAG}%')`);
        await catalog.$executeRawUnsafe(`DELETE FROM products WHERE slug LIKE '${TAG}%'`);
        await catalog.$executeRawUnsafe(`DELETE FROM shipping_lanes WHERE from_country_id IN (SELECT id FROM countries WHERE code LIKE 'Z%')`);
        await catalog.$executeRawUnsafe(`DELETE FROM country_fees WHERE country_id IN (SELECT id FROM countries WHERE code LIKE 'Z%')`);
        await catalog.$executeRawUnsafe(`DELETE FROM categories WHERE slug LIKE '${TAG}%'`);
        await catalog.$executeRawUnsafe(`DELETE FROM countries WHERE code LIKE 'Z%'`);
        await auth.$executeRawUnsafe(`DELETE FROM deletion_batches WHERE root_label LIKE '${TAG}%'`);
        await auth.$executeRawUnsafe(`DELETE FROM activity_log WHERE entity_label LIKE '${TAG}%'`);
    };
    try {
        await cleanup();
        console.log('\nBuilding fixture …');
        const country = await catalog.country.create({
            data: {
                nameAr: `${TAG} بلد`, nameEn: `${TAG} Testland`, nameRu: `${TAG} Strana`,
                code: 'ZT', currencyCode: 'TTD', currencySymbol: 'T$',
                flagSvg: 'zt.svg', active: true,
            },
        });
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
        const mkProduct = async (suffix, n) => {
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
        console.log(`  country#${country.id}, category#${category.id}, ` +
            `products #${main1.product.id} + #${decoy.product.id}, lane#${lane.id}`);
        console.log('\nArchiving the decoy product separately (its own batch) …');
        const decoyBatch = await soft.archive('product', String(decoy.product.id), null);
        console.log(`  decoy batch ${decoyBatch.batchId} — ${decoyBatch.total} row(s)`);
        check('decoy product archived', await archived('products', decoy.product.id), true);
        console.log('\nPreviewing the country delete …');
        const pre = await soft.preview('country', String(country.id));
        console.log('  ' + pre.steps.map((s) => `${s.label}=${s.count}`).join(', ') + ` (total ${pre.total})`);
        check('preview counts only LIVE skus', pre.steps.find((s) => s.table === 'product_skus')?.count, 3);
        check('preview counts only LIVE offers', pre.steps.find((s) => s.table === 'product_country_offers')?.count, 1);
        console.log('\nArchiving the country …');
        const batch = await soft.archive('country', String(country.id), null);
        console.log(`  batch ${batch.batchId} — ` + batch.steps.map((s) => `${s.label}=${s.count}`).join(', '));
        check('country archived', await archived('countries', country.id), true);
        check('country_fees archived', (await catalog.$queryRawUnsafe(`SELECT deleted_at AS d FROM country_fees WHERE country_id = ?`, country.id))[0].d !== null, true);
        check('lane archived', await archived('shipping_lanes', lane.id), true);
        check('offer archived', await archived('product_country_offers', main1.offer.id), true);
        check('alpha product archived', await archived('products', main1.product.id), true);
        check('origin country untouched', await archived('countries', origin.id), false);
        check('category untouched', await archived('categories', category.id), false);
        const liveSkus = await catalog.$queryRawUnsafe(`SELECT COUNT(*) n FROM product_skus WHERE country_id = ? AND deleted_at IS NULL`, country.id);
        check('no live SKUs left in the country', Number(liveSkus[0].n), 0);
        const orphans = await catalog.$queryRawUnsafe(`SELECT COUNT(*) n FROM product_skus s JOIN sku_list l ON l.id = s.sku_list_id WHERE l.code LIKE '${TAG}%' AND s.country_id IS NULL`);
        check('no SKU was orphaned to a NULL country_id', Number(orphans[0].n), 0);
        const decoyStamp = await catalog.$queryRawUnsafe(`SELECT deleted_batch AS b FROM products WHERE id = ?`, decoy.product.id);
        check('decoy still carries its own batch', decoyStamp[0].b, decoyBatch.batchId);
        console.log('\nRestoring the country …');
        const res = await soft.restore(batch.batchId, null);
        console.log(`  restored ${res.total} row(s)` + (res.drift.length ? ` — drift: ${res.drift.join('; ')}` : ''));
        check('country live again', await archived('countries', country.id), false);
        check('country_fees live again', (await catalog.$queryRawUnsafe(`SELECT deleted_at AS d FROM country_fees WHERE country_id = ?`, country.id))[0].d === null, true);
        check('lane live again', await archived('shipping_lanes', lane.id), false);
        check('offer live again', await archived('product_country_offers', main1.offer.id), false);
        check('alpha product live again', await archived('products', main1.product.id), false);
        check('no restore drift', res.drift, []);
        const backSkus = await catalog.$queryRawUnsafe(`SELECT COUNT(*) n FROM product_skus WHERE product_id = ? AND deleted_at IS NULL`, main1.product.id);
        check('all 3 alpha SKUs restored', Number(backSkus[0].n), 3);
        check('DECOY STAYS ARCHIVED after country restore', await archived('products', decoy.product.id), true);
        const decoySkus = await catalog.$queryRawUnsafe(`SELECT COUNT(*) n FROM product_skus WHERE product_id = ? AND deleted_at IS NULL`, decoy.product.id);
        check('decoy SKUs stay archived too', Number(decoySkus[0].n), 0);
        console.log('\nChecking a batch cannot be restored twice …');
        let twice = false;
        try {
            await soft.restore(batch.batchId, null);
        }
        catch {
            twice = true;
        }
        check('second restore refused', twice, true);
        console.log('\nChecking system roles cannot be archived …');
        const sa = await auth.role.findUnique({ where: { key: 'super-admin' } });
        let blocked = false;
        if (sa) {
            try {
                await soft.archive('role', String(sa.id), null);
            }
            catch {
                blocked = true;
            }
        }
        check('super-admin role refuses to archive', blocked, true);
        console.log('\nChecking the activity trail recorded all of it …');
        const activity = app.get(activity_service_1.ActivityService);
        const before = activity.stats();
        check('events were buffered, not written inline', before.buffered > 0, true);
        check('no events dropped', before.dropped, 0);
        await activity.flushNow();
        const deadline = Date.now() + 30_000;
        for (;;) {
            const [{ n }] = await auth.$queryRawUnsafe(`SELECT COUNT(*) n FROM activity_log WHERE entity_label LIKE '${TAG}%'`);
            if (Number(n) >= 3 || Date.now() > deadline)
                break;
            await new Promise((r) => setTimeout(r, 500));
        }
        const rows = await auth.$queryRawUnsafe(`SELECT action, entity_type, entity_id, summary FROM activity_log
        WHERE entity_label LIKE '${TAG}%' ORDER BY occurred_at, id`);
        console.log('  ' + rows.map((r) => r.action).join(', '));
        check('country.archived recorded', rows.some((r) => r.action === 'country.archived' && r.entity_id === String(country.id)), true);
        check('country.restored recorded', rows.some((r) => r.action === 'country.restored' && r.entity_id === String(country.id)), true);
        check('product.archived recorded for the decoy', rows.some((r) => r.action === 'product.archived' && r.entity_id === String(decoy.product.id)), true);
        check('all rows share one activity_log table', [...new Set(rows.map((r) => r.entity_type))].sort(), ['country', 'product']);
        check('buffer drained', activity.stats().buffered, 0);
    }
    finally {
        console.log('\nCleaning up fixture …');
        await cleanup();
        await app.close();
    }
    console.log(`\n${pass} passed, ${fail} failed.`);
    process.exit(fail === 0 ? 0 : 1);
}
void main();
//# sourceMappingURL=soft-delete-verify.js.map