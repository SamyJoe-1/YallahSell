"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const prisma_service_1 = require("../prisma/prisma.service");
const soft_delete_service_1 = require("../soft-delete/soft-delete.service");
const catalog_service_1 = require("../catalog/catalog.service");
const catalog_product_service_1 = require("../catalog/catalog.product.service");
const admin_catalog_service_1 = require("../admin/admin.catalog.service");
const cache_service_1 = require("../cache/cache.service");
const authz_service_1 = require("../authz/authz.service");
const admin_access_service_1 = require("../admin/admin.access.service");
const catalog_models_1 = require("../catalog/catalog.models");
const catalog_inputs_1 = require("../catalog/dto/catalog.inputs");
const TAG = 'ZZLEAK';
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
        logger: ['error'],
    });
    const catalog = app.get(catalog_prisma_service_1.CatalogPrismaService);
    const auth = app.get(prisma_service_1.PrismaService);
    const soft = app.get(soft_delete_service_1.SoftDeleteService);
    const storefront = app.get(catalog_service_1.CatalogService);
    const detail = app.get(catalog_product_service_1.CatalogProductService);
    const admin = app.get(admin_catalog_service_1.AdminCatalogService);
    const cache = app.get(cache_service_1.CacheService);
    const cleanup = async () => {
        try {
            await catalog.$executeRawUnsafe(`DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE reference LIKE '${TAG}%')`);
            await catalog.$executeRawUnsafe(`DELETE FROM orders WHERE reference LIKE '${TAG}%'`);
        }
        catch {
        }
        await catalog.$executeRawUnsafe(`DELETE s FROM product_skus s JOIN sku_list l ON l.id = s.sku_list_id WHERE l.code LIKE '${TAG}%'`);
        await catalog.$executeRawUnsafe(`DELETE FROM sku_list WHERE code LIKE '${TAG}%'`);
        await catalog.$executeRawUnsafe(`DELETE FROM product_country_offers WHERE product_id IN (SELECT id FROM products WHERE slug LIKE '${TAG}%')`);
        await catalog.$executeRawUnsafe(`DELETE FROM products WHERE slug LIKE '${TAG}%'`);
        await catalog.$executeRawUnsafe(`DELETE FROM country_fees WHERE country_id IN (SELECT id FROM countries WHERE code = 'ZL')`);
        await catalog.$executeRawUnsafe(`DELETE FROM countries WHERE code = 'ZL'`);
        await catalog.$executeRawUnsafe(`DELETE FROM categories WHERE slug LIKE '${TAG}%'`);
        await auth.$executeRawUnsafe(`DELETE FROM deletion_batches WHERE root_label LIKE '${TAG}%'`);
        await auth.$executeRawUnsafe(`DELETE FROM activity_log WHERE entity_label LIKE '${TAG}%'`);
    };
    try {
        await cleanup();
        console.log('\nBuilding a live product on the storefront …');
        const country = await catalog.country.create({
            data: {
                nameAr: `${TAG} ar`, nameEn: `${TAG} Leakland`, nameRu: `${TAG} ru`,
                code: 'ZL', currencyCode: 'ZLD', flagSvg: 'zl.svg', active: true,
            },
        });
        await catalog.countryFee.create({
            data: { countryId: country.id, deliveryFee: '5.00', callcenterFee: '1.00' },
        });
        const category = await catalog.category.create({
            data: {
                nameAr: `${TAG} c`, nameEn: `${TAG} Category`, nameRu: `${TAG} c`,
                slug: `${TAG}-cat`, active: true,
            },
        });
        const product = await catalog.product.create({
            data: {
                titleAr: `${TAG} ar`, titleEn: `${TAG} Leaky Product`, titleRu: `${TAG} ru`,
                slug: `${TAG}-product`, categoryId: category.id,
                availability: true, price: '99.00',
                status: 'accepted_admin',
            },
        });
        await catalog.productCountryOffer.create({
            data: {
                productId: product.id, countryId: country.id,
                shipsFromCountryId: country.id, minTraderPrice: '99.00',
                active: true, skuCount: 1,
            },
        });
        const sku = await catalog.productSku.create({
            data: {
                productId: product.id, countryId: country.id,
                skuListId: (await catalog.skuList.create({ data: { productId: product.id, countryId: country.id, code: `${TAG}-sku-1`, stock: 10, isDropshipping: true } })).id,
                varietyKey: '', traderPrice: '99.00', stock: 10, active: true,
            },
        });
        let orderId = null;
        try {
            await catalog.$executeRawUnsafe(`INSERT INTO orders
           (reference, type, status, country_id, currency_code, merchant_id, merchant_key,
            stock_managed, finance_managed, client_name, client_phone, epoch, created_at)
         VALUES (?, 'drop_shipping', 'pending', ?, 'ZLD', 1, 0, 1, 1, ?, '+900000000', 1, NOW())`, `${TAG}-ORD-1`, country.id, `${TAG} Buyer`);
            const orderRow = await catalog.$queryRawUnsafe(`SELECT id FROM orders WHERE reference = ?`, `${TAG}-ORD-1`);
            orderId = orderRow[0].id;
            await catalog.$executeRawUnsafe(`INSERT INTO order_items
           (order_id, sku_id, product_id, kind, merchant_key, qty, unit_cost, unit_price, line_total)
         VALUES (?, ?, ?, 'primary', 0, 2, '89.00', NULL, '0.00')`, orderId, sku.id, product.id);
        }
        catch (e) {
            const msg = e.message.replace(/\s+/g, ' ').trim().slice(0, 160);
            console.log(`  ⚠ orders fixture unavailable — skipping orders-history checks (${msg || 'orders table not usable here'})`);
        }
        await cache.bumpVersion('catalog');
        const beforeDetail = await detail.bySlug(`${TAG}-product`, catalog_models_1.Locale.en);
        check('product page renders while live', beforeDetail !== null, true);
        console.log('\nArchiving the product …');
        const batch = await soft.archive('product', String(product.id), null);
        console.log(`  batch ${batch.batchId} — ${batch.total} row(s)`);
        if (orderId !== null) {
            console.log('\nOrders (immutable history):');
            const soldLine = await catalog.orderItem.findFirst({
                where: { orderId },
                select: {
                    qty: true,
                    productId: true,
                    sku: { select: { products: { select: { titleEn: true } } } },
                },
            });
            check('archived product still names its line in a sold order', soldLine?.sku?.products.titleEn ?? null, `${TAG} Leaky Product`);
            check('sold order line is untouched (qty, product id preserved)', { qty: soldLine?.qty ?? null, productId: soldLine?.productId ?? null }, { qty: 2, productId: product.id });
            const purgeView = await soft.purgePreview(batch.batchId);
            check('purge of a product batch referenced by an order is blocked', purgeView.blockers.some((b) => b.table === 'order_items'), true);
        }
        console.log('\nPublic storefront:');
        const afterDetail = await detail.bySlug(`${TAG}-product`, catalog_models_1.Locale.en);
        check('product page 404s once archived', afterDetail, null);
        const sitemap = await storefront.slugsForSitemap(0, 5000);
        check('absent from the sitemap', sitemap.some((r) => r.slug === `${TAG}-product`), false);
        const listing = await storefront.products({
            locale: catalog_models_1.Locale.en,
            limit: 100,
            sort: catalog_inputs_1.ProductSort.NEWEST,
        });
        check('absent from the product listing', listing.items.some((i) => i.slug === `${TAG}-product`), false);
        console.log('\nAdmin lists:');
        const adminProducts = await admin.products({
            page: 1, perPage: 100, dir: 'desc', datePreset: 'all',
        });
        check('absent from the admin products list', adminProducts.rows.some((r) => r.slug === `${TAG}-product`), false);
        console.log('\nArchiving the country …');
        await soft.archive('country', String(country.id), null);
        await cache.bumpVersion('catalog');
        const adminCountries = await admin.countries({
            page: 1, perPage: 200, dir: 'desc', datePreset: 'all',
        });
        check('archived country absent from the admin countries list', adminCountries.rows.some((r) => r.code === 'ZL'), false);
        const afterCountry = await detail.bySlug(`${TAG}-product`, catalog_models_1.Locale.en);
        check('product still not reachable with its only country archived', afterCountry, null);
        console.log('\nAuthorization:');
        const role = await auth.role.create({
            data: {
                key: `${TAG}-role`, name: `${TAG} Role`, scope: 'admin',
                description: 'leak test',
            },
        });
        const perm = await auth.permission.findFirst({ where: { key: 'products.view' } });
        if (perm) {
            await auth.rolePermission.create({
                data: { roleId: role.id, permissionId: perm.id },
            });
        }
        const victim = await auth.user.create({
            data: {
                firstName: TAG, lastName: 'Victim', email: `${TAG.toLowerCase()}@example.test`,
                username: `${TAG.toLowerCase()}-victim`,
                status: 'active', roleId: role.id,
            },
        });
        await auth.userRole.create({ data: { userId: victim.id, roleId: role.id } });
        const authz = app.get(authz_service_1.AuthzService);
        const beforePerms = await authz.getEffectivePermissions(victim.id);
        check('role grants its permission while live', beforePerms.has('products.view'), true);
        await soft.archive('role', String(role.id), null);
        await authz.invalidateAllPerms();
        const afterPerms = await authz.getEffectivePermissions(victim.id);
        check('ARCHIVED ROLE GRANTS NOTHING', afterPerms.has('products.view'), false);
        const roleOpts = await app.get(admin_access_service_1.AdminAccessService).roleOptions();
        check('archived role not offered as an assignment option', roleOpts.some((r) => r.key === `${TAG}-role`), false);
        console.log('\nRestoring the product …');
        await soft.restore(batch.batchId, null);
        await cache.bumpVersion('catalog');
        const restored = await detail.bySlug(`${TAG}-product`, catalog_models_1.Locale.en);
        check('product row is live again after restore', restored !== null, true);
        await auth.$executeRawUnsafe(`DELETE FROM user_roles WHERE user_id = ?`, victim.id);
        await auth.$executeRawUnsafe(`DELETE FROM role_permissions WHERE role_id = ?`, role.id);
        await auth.$executeRawUnsafe(`DELETE FROM users WHERE id = ?`, victim.id);
        await auth.$executeRawUnsafe(`DELETE FROM roles WHERE id = ?`, role.id);
    }
    finally {
        console.log('\nCleaning up …');
        await cleanup();
        await app.close();
    }
    console.log(`\n${pass} passed, ${fail} failed.`);
    process.exit(fail === 0 ? 0 : 1);
}
void main();
//# sourceMappingURL=leak-verify.js.map