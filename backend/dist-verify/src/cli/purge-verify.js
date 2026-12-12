"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const prisma_service_1 = require("../prisma/prisma.service");
const soft_delete_service_1 = require("../soft-delete/soft-delete.service");
const cascade_plan_1 = require("../soft-delete/cascade-plan");
const fk_graph_1 = require("../soft-delete/fk-graph");
const TAG = 'ZZPURGE';
let pass = 0;
let fail = 0;
const failures = [];
function check(label, actual, expected) {
    const a = JSON.stringify(actual, bigintSafe);
    const e = JSON.stringify(expected, bigintSafe);
    if (a === e) {
        pass++;
        console.log(`  ✓ ${label}`);
    }
    else {
        fail++;
        failures.push(label);
        console.log(`  ✗ ${label}\n      expected ${e}, got ${a}`);
    }
}
function bigintSafe(_k, v) {
    return typeof v === 'bigint' ? String(v) : v;
}
const VOLATILE = new Set(['updated_at', 'deleted_at', 'deleted_by', 'deleted_batch']);
function stableRow(row) {
    const out = {};
    for (const [k, v] of Object.entries(row)) {
        if (VOLATILE.has(k))
            continue;
        out[k] = v instanceof Date ? v.toISOString() : typeof v === 'bigint' ? String(v) : v;
    }
    return out;
}
async function main() {
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, {
        logger: ['error', 'warn'],
    });
    const catalog = app.get(catalog_prisma_service_1.CatalogPrismaService);
    const auth = app.get(prisma_service_1.PrismaService);
    const soft = app.get(soft_delete_service_1.SoftDeleteService);
    const client = (db) => db === 'auth' ? auth : catalog;
    const fkCache = {};
    const fks = async (db) => {
        if (!fkCache[db]) {
            const rows = await client(db).$queryRawUnsafe(fk_graph_1.FK_QUERY);
            fkCache[db] = (0, fk_graph_1.foldForeignKeys)(rows);
        }
        return fkCache[db];
    };
    const snapshot = async (entity, rootId) => {
        const plan = cascade_plan_1.CASCADE_PLANS[entity];
        const out = {};
        const rootRows = await client(plan.db).$queryRawUnsafe(`SELECT * FROM \`${plan.table}\` WHERE id = ?`, rootId);
        out[plan.table] = rootRows.map(stableRow);
        for (const step of plan.steps) {
            if (step.requiresBatch)
                continue;
            const where = step.where.replace(/:root/g, '?');
            const params = (step.where.match(/:root/g) ?? []).map(() => rootId);
            const rows = await client(step.db).$queryRawUnsafe(`SELECT * FROM \`${step.table}\` WHERE (${where})`, ...params);
            out[step.table] = rows
                .map(stableRow)
                .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
        }
        return out;
    };
    const orphans = async (db) => {
        const found = [];
        for (const fk of await fks(db)) {
            if (fk.childColumns.length !== 1)
                continue;
            const [cc] = fk.childColumns;
            const [pc] = fk.parentColumns;
            const rows = await client(db).$queryRawUnsafe(`SELECT COUNT(*) AS n FROM \`${fk.child}\` c
          WHERE c.\`${cc}\` IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM \`${fk.parent}\` p WHERE p.\`${pc}\` = c.\`${cc}\`)`);
            const n = Number(rows[0].n);
            if (n > 0)
                found.push(`${fk.child}.${cc} → ${fk.parent}.${pc}: ${n} orphan(s)`);
        }
        return found;
    };
    const rowCount = async (db, table, where, ...params) => {
        const r = await client(db).$queryRawUnsafe(`SELECT COUNT(*) AS n FROM \`${table}\` WHERE ${where}`, ...params);
        return Number(r[0].n);
    };
    const cleanup = async () => {
        await catalog.$executeRawUnsafe(`DELETE s FROM product_skus s JOIN sku_list l ON l.id = s.sku_list_id WHERE l.code LIKE '${TAG}%'`);
        await catalog.$executeRawUnsafe(`DELETE FROM sku_list WHERE code LIKE '${TAG}%'`);
        await catalog.$executeRawUnsafe(`DELETE FROM product_country_offers WHERE product_id IN (SELECT id FROM products WHERE slug LIKE '${TAG}%')`);
        await catalog.$executeRawUnsafe(`DELETE FROM product_country_offers WHERE country_id IN (SELECT id FROM countries WHERE code LIKE 'Y%')`);
        await catalog.$executeRawUnsafe(`DELETE FROM service_requests WHERE name LIKE '${TAG}%'`);
        await catalog.$executeRawUnsafe(`DELETE FROM collection_products WHERE collection_id IN (SELECT id FROM collections WHERE slug LIKE '${TAG}%')`);
        await catalog.$executeRawUnsafe(`DELETE FROM products WHERE slug LIKE '${TAG}%'`);
        await catalog.$executeRawUnsafe(`DELETE FROM collections WHERE slug LIKE '${TAG}%'`);
        await catalog.$executeRawUnsafe(`DELETE FROM banners WHERE alt_en LIKE '${TAG}%'`);
        await catalog.$executeRawUnsafe(`DELETE FROM shipping_lanes WHERE from_country_id IN (SELECT id FROM countries WHERE code LIKE 'Y%') OR to_country_id IN (SELECT id FROM countries WHERE code LIKE 'Y%')`);
        await catalog.$executeRawUnsafe(`DELETE FROM country_fees WHERE country_id IN (SELECT id FROM countries WHERE code LIKE 'Y%')`);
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
        const mkProduct = async (suffix, n, ownerId) => {
            const p = await catalog.product.create({
                data: {
                    titleAr: `${TAG} ${suffix}`, titleEn: `${TAG} ${suffix}`,
                    titleRu: `${TAG} ${suffix}`, slug: `${TAG}-${suffix}`,
                    categoryId: category.id, availability: true,
                    ...(ownerId ? { ownerSellerId: ownerId, supplyModel: 'seller_owned' } : {}),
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
            data: { productId: alpha.product.id, countryId: dest.id, name: `${TAG} lead`,
                phone: '+100000000', wantsCallcenter: true },
        });
        console.log(`  countries #${dest.id}/#${origin.id}, category #${category.id}, ` +
            `products #${alpha.product.id}/#${beta.product.id}, lane #${lane.id}, ` +
            `seller #${seller.id}, role #${role.id}, permission #${permission.id}`);
        console.log('\n── PASS 1 — archive → restore must be byte-exact ──');
        const roundTrip = async (entity, id, label) => {
            console.log(`\n  ${label}`);
            const before = await snapshot(entity, id);
            const arch = await soft.archive(entity, id, null);
            const plan = cascade_plan_1.CASCADE_PLANS[entity];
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
        await roundTrip('serviceRequest', String((await catalog.serviceRequest.findFirstOrThrow({ where: { name: `${TAG} lead` } })).id), 'service request');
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
        await auth.userRole.create({ data: { userId: seller.id, roleId: role.id } });
        const roleBatch = await soft.archive('role', String(role.id), null);
        check('role archive leaves user_roles alone', await rowCount('auth', 'user_roles', 'role_id = ?', role.id), 1);
        await soft.restore(roleBatch.batchId, null);
        check('restored role still has its member', await rowCount('auth', 'user_roles', 'role_id = ?', role.id), 1);
        console.log('\n── PASS 2 — force delete must be complete and contained ──');
        console.log('\n  blocked purge (RESTRICT edges still pointing in)');
        const originBatch = await soft.archive('country', String(origin.id), null);
        const originPreview = await soft.purgePreview(originBatch.batchId);
        check('preview finds the blocking references', originPreview.blockers.length > 0, true);
        let refused = false;
        try {
            await soft.purge(originBatch.batchId, null);
        }
        catch {
            refused = true;
        }
        check('purge refuses rather than half-deleting', refused, true);
        check('origin country still there after the refusal', await rowCount('catalog', 'countries', 'id = ?', origin.id), 1);
        await soft.restore(originBatch.batchId, null);
        console.log('\n  purge a product subtree');
        const alphaSkus = await rowCount('catalog', 'product_skus', 'product_id = ?', alpha.product.id);
        const alphaBatch = await soft.archive('product', String(alpha.product.id), null);
        const alphaPreview = await soft.purgePreview(alphaBatch.batchId);
        check('preview counts the SKUs', alphaPreview.steps.find((s) => s.table === 'product_skus')?.count, alphaSkus);
        check('preview declares the collection edge as collateral', alphaPreview.collateral.some((c) => c.table === 'collection_products'), true);
        check('preview is not blocked', alphaPreview.blockers, []);
        const purged = await soft.purge(alphaBatch.batchId, null);
        check('purge destroyed the whole subtree', purged.total, alphaPreview.total);
        check('product row is gone', await rowCount('catalog', 'products', 'id = ?', alpha.product.id), 0);
        check('its SKUs are gone', await rowCount('catalog', 'product_skus', 'product_id = ?', alpha.product.id), 0);
        check('its offer is gone', await rowCount('catalog', 'product_country_offers', 'product_id = ?', alpha.product.id), 0);
        check('the collection membership went with it (DB cascade)', await rowCount('catalog', 'collection_products', 'product_id = ?', alpha.product.id), 0);
        check('THE SIBLING PRODUCT SURVIVED', await rowCount('catalog', 'products', 'id = ?', beta.product.id), 1);
        check('the sibling kept its SKUs', await rowCount('catalog', 'product_skus', 'product_id = ?', beta.product.id), 2);
        check('the collection itself survived', await rowCount('catalog', 'collections', 'id = ?', collection.id), 1);
        check('no orphaned row anywhere in the catalog', await orphans('catalog'), []);
        let restoreAfterPurge = false;
        try {
            await soft.restore(alphaBatch.batchId, null);
        }
        catch {
            restoreAfterPurge = true;
        }
        check('restore is refused after a purge', restoreAfterPurge, true);
        const betaBatch = await soft.archive('product', String(beta.product.id), null);
        await soft.restore(betaBatch.batchId, null);
        let purgeAfterRestore = false;
        try {
            await soft.purge(betaBatch.batchId, null);
        }
        catch {
            purgeAfterRestore = true;
        }
        check('purge is refused after a restore', purgeAfterRestore, true);
        console.log('\n  purge a user (cross-database)');
        const owned = await mkProduct('owned', 1, seller.id);
        await catalog.productSku.update({
            where: { id: (await catalog.productSku.findFirstOrThrow({
                    where: { productId: owned.product.id }
                })).id },
            data: { ownerSellerId: seller.id, ownerKey: seller.id, traderPrice: null },
        });
        const userBatch = await soft.archive('user', String(seller.id), null);
        const userPreview = await soft.purgePreview(userBatch.batchId);
        check('user purge sees rows in BOTH databases', userPreview.steps.some((s) => s.table === 'products') &&
            userPreview.steps.some((s) => s.table === 'users'), true);
        const userPurge = await soft.purge(userBatch.batchId, null);
        check('user purge destroyed both sides', userPurge.total > 0, true);
        check('the user is gone', await rowCount('auth', 'users', 'id = ?', seller.id), 0);
        check('their seller-owned product is gone', await rowCount('catalog', 'products', 'id = ?', owned.product.id), 0);
        check('their role membership went with them (DB cascade)', await rowCount('auth', 'user_roles', 'user_id = ?', seller.id), 0);
        check('the ROLE itself survived', await rowCount('auth', 'roles', 'id = ?', role.id), 1);
        check('no orphan in auth after the user purge', await orphans('auth'), []);
        check('no orphan in catalog after the user purge', await orphans('catalog'), []);
        const receipt = await auth.deletionBatch.findUniqueOrThrow({
            where: { id: alphaBatch.batchId },
        });
        check('the batch row outlived its rows', receipt.purgedAt !== null, true);
        check('it still names what was destroyed', receipt.rootLabel?.startsWith(TAG), true);
        check('and how many rows that was', receipt.purgedRows, purged.total);
    }
    finally {
        console.log('\nCleaning up …');
        await cleanup().catch((e) => console.error(`  cleanup failed: ${e.message}`));
        await app.close();
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    if (fail > 0) {
        console.log(`failed: ${failures.join(' · ')}`);
        process.exit(1);
    }
}
main().catch((e) => {
    console.error(e);
    process.exit(1);
});
//# sourceMappingURL=purge-verify.js.map