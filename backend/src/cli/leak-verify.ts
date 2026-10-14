/* eslint-disable no-console */
/**
 * Archived rows must not leak into ANY read path.
 *
 *   npm run leak:verify
 *
 * The soft-delete engine writes tombstones correctly; this proves the other
 * half — that every read actually honours them. Those are independent failures,
 * and the second one is far more dangerous: the delete APPEARS to work, the
 * Archive screen shows the row, and the storefront keeps serving it.
 *
 * WHY THIS FILE EXISTS AT ALL, rather than a global Prisma hook:
 *   A `$extends` query extension intercepts only TOP-LEVEL operations. The
 *   product page reads its offers and SKUs as NESTED relation reads inside one
 *   findUnique, and a global hook cannot reach them — it would have produced a
 *   green build and a leaking product page. Since the filter must therefore be
 *   written by hand at each site, the guarantee has to come from a test that
 *   exercises the real services, not from a mechanism.
 *
 * Every assertion below calls the actual service the storefront and dashboard
 * call. Nothing is asserted against SQL written for the test.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { SoftDeleteService } from '../soft-delete/soft-delete.service';
import { CatalogService } from '../catalog/catalog.service';
import { CatalogProductService } from '../catalog/catalog.product.service';
import { AdminCatalogService } from '../admin/admin.catalog.service';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { AdminAccessService } from '../admin/admin.access.service';
import { Locale } from '../catalog/catalog.models';
import { ProductSort } from '../catalog/dto/catalog.inputs';

const TAG = 'ZZLEAK';
let pass = 0;
let fail = 0;

function check(label: string, actual: unknown, expected: unknown): void {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    pass++;
    console.log(`  ✓ ${label}`);
  } else {
    fail++;
    console.log(
      `  ✗ ${label}\n      expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  const catalog = app.get(CatalogPrismaService);
  const auth = app.get(PrismaService);
  const soft = app.get(SoftDeleteService);
  const storefront = app.get(CatalogService);
  const detail = app.get(CatalogProductService);
  const admin = app.get(AdminCatalogService);
  const cache = app.get(CacheService);

  const cleanup = async (): Promise<void> => {
    // Orders (016) may not exist in every catalog DB this is pointed at — the
    // fixture that needs them is itself guarded, so tolerate their absence here.
    try {
      await catalog.$executeRawUnsafe(`DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE reference LIKE '${TAG}%')`);
      await catalog.$executeRawUnsafe(`DELETE FROM orders WHERE reference LIKE '${TAG}%'`);
    } catch {
      /* no orders table here */
    }
    await catalog.$executeRawUnsafe(`DELETE s FROM product_skus s JOIN sku_list l ON l.id = s.sku_list_id WHERE l.code LIKE '${TAG}%'`);
    await catalog.$executeRawUnsafe(`DELETE FROM sku_list WHERE code LIKE '${TAG}%'`);
    await catalog.$executeRawUnsafe(
      `DELETE FROM product_country_offers WHERE product_id IN (SELECT id FROM products WHERE slug LIKE '${TAG}%')`,
    );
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
        // Explicit since migration 009: marketplace visibility is `status`, and
        // a newly created product starts at `moderator_approval` — invisible by
        // design. The fixture is testing the ARCHIVE gate, so it publishes the
        // product first rather than relying on a default that no longer means
        // "live".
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

    // A SOLD order that already bought this exact SKU. An order is history: the
    // catalog moving underneath it — a product archived, a SKU retired — must
    // not rewrite what the customer bought or blank its name on the record.
    // `merchant_key = 0` (drop_shipping) matches the SKU's own key, so the
    // composite FKs order_items -> orders and order_items -> product_skus hold.
    //
    // The `orders` schema (migration 016) is not present in every catalog DB
    // this script may be pointed at. When it is missing the fixture cannot be
    // built, and the three checks below are reported as skipped rather than
    // failing the suite — they are additive coverage, not the file's core.
    let orderId: bigint | null = null;
    try {
      await catalog.$executeRawUnsafe(
        `INSERT INTO orders
           (reference, type, status, country_id, currency_code, merchant_id, merchant_key,
            stock_managed, finance_managed, client_name, client_phone, epoch, created_at)
         VALUES (?, 'drop_shipping', 'pending', ?, 'ZLD', 1, 0, 1, 1, ?, '+900000000', 1, NOW())`,
        `${TAG}-ORD-1`, country.id, `${TAG} Buyer`,
      );
      const orderRow = await catalog.$queryRawUnsafe<Array<{ id: bigint }>>(
        `SELECT id FROM orders WHERE reference = ?`, `${TAG}-ORD-1`,
      );
      orderId = orderRow[0].id;
      await catalog.$executeRawUnsafe(
        `INSERT INTO order_items
           (order_id, sku_id, product_id, kind, merchant_key, qty, unit_cost, unit_price, line_total)
         VALUES (?, ?, ?, 'primary', 0, 2, '89.00', NULL, '0.00')`,
        orderId, sku.id, product.id,
      );
    } catch (e) {
      const msg = (e as Error).message.replace(/\s+/g, ' ').trim().slice(0, 160);
      console.log(`  ⚠ orders fixture unavailable — skipping orders-history checks (${msg || 'orders table not usable here'})`);
    }

    // The cache is version-namespaced; archiving bumps it, but the fixture was
    // created behind Prisma directly, so clear it explicitly to be certain the
    // "before" reads are not answered from a stale entry.
    await cache.bumpVersion('catalog');

    const beforeDetail = await detail.bySlug(`${TAG}-product`, Locale.en);
    check('product page renders while live', beforeDetail !== null, true);

    // ── Archive it ───────────────────────────────────────────────────────────
    console.log('\nArchiving the product …');
    const batch = await soft.archive('product', String(product.id), null);
    console.log(`  batch ${batch.batchId} — ${batch.total} row(s)`);

    // ── Orders are history: an archived product must NOT touch a sold order ───
    if (orderId !== null) {
      console.log('\nOrders (immutable history):');
      // Same nested read the queue and the detail page use (orders.service.ts)
      // — no `deletedAt` filter on the sku/product hop, on purpose. The line
      // and its product title must still resolve with the product archived.
      const soldLine = await catalog.orderItem.findFirst({
        where: { orderId },
        select: {
          qty: true,
          productId: true,
          sku: { select: { products: { select: { titleEn: true } } } },
        },
      });
      check('archived product still names its line in a sold order',
        soldLine?.sku?.products.titleEn ?? null, `${TAG} Leaky Product`);
      check('sold order line is untouched (qty, product id preserved)',
        { qty: soldLine?.qty ?? null, productId: soldLine?.productId ?? null },
        { qty: 2, productId: product.id });

      // And force-delete must be REFUSED while an order line points at the SKU
      // — fk_items_sku is ON DELETE RESTRICT, surfaced as a named blocker
      // before any transaction opens.
      const purgeView = await soft.purgePreview(batch.batchId);
      check('purge of a product batch referenced by an order is blocked',
        purgeView.blockers.some((b) => b.table === 'order_items'), true);
    }

    // ── Public storefront ────────────────────────────────────────────────────
    console.log('\nPublic storefront:');
    const afterDetail = await detail.bySlug(`${TAG}-product`, Locale.en);
    check('product page 404s once archived', afterDetail, null);

    const sitemap = await storefront.slugsForSitemap(0, 5000);
    check('absent from the sitemap',
      sitemap.some((r) => r.slug === `${TAG}-product`), false);

    const listing = await storefront.products({
      locale: Locale.en,
      limit: 100,
      sort: ProductSort.NEWEST,
    } as Parameters<typeof storefront.products>[0]);
    check('absent from the product listing',
      listing.items.some((i) => i.slug === `${TAG}-product`), false);

    // ── Admin lists ──────────────────────────────────────────────────────────
    console.log('\nAdmin lists:');
    const adminProducts = await admin.products({
      page: 1, perPage: 100, dir: 'desc', datePreset: 'all',
    } as unknown as Parameters<typeof admin.products>[0]);
    check('absent from the admin products list',
      adminProducts.rows.some((r) => r.slug === `${TAG}-product`), false);

    // ── The country, and everything under it ─────────────────────────────────
    console.log('\nArchiving the country …');
    await soft.archive('country', String(country.id), null);
    await cache.bumpVersion('catalog');

    const adminCountries = await admin.countries({
      page: 1, perPage: 200, dir: 'desc', datePreset: 'all',
    } as unknown as Parameters<typeof admin.countries>[0]);
    check('archived country absent from the admin countries list',
      adminCountries.rows.some((r) => r.code === 'ZL'), false);

    // `fees()` is private, and reaching into it would test the implementation
    // rather than the behaviour. The observable consequence is what matters:
    // with the country archived, its offer is gone from the product page.
    const afterCountry = await detail.bySlug(`${TAG}-product`, Locale.en);
    check('product still not reachable with its only country archived',
      afterCountry, null);

    // ── Authz: an archived role must grant nothing ───────────────────────────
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

    const authz = app.get(AuthzService);
    const beforePerms = await authz.getEffectivePermissions(victim.id);
    check('role grants its permission while live', beforePerms.has('products.view'), true);

    await soft.archive('role', String(role.id), null);
    await authz.invalidateAllPerms();

    const afterPerms = await authz.getEffectivePermissions(victim.id);
    // The critical one: user_roles rows are intentionally NOT deleted, so a
    // membership-only check would still grant this.
    check('ARCHIVED ROLE GRANTS NOTHING', afterPerms.has('products.view'), false);

    const roleOpts = await app.get(AdminAccessService).roleOptions();
    check('archived role not offered as an assignment option',
      roleOpts.some((r) => r.key === `${TAG}-role`), false);

    // ── Restore puts it all back ─────────────────────────────────────────────
    console.log('\nRestoring the product …');
    await soft.restore(batch.batchId, null);
    await cache.bumpVersion('catalog');
    const restored = await detail.bySlug(`${TAG}-product`, Locale.en);
    // The country is still archived, so the page has no offers — but the
    // product row itself must be back and reachable.
    check('product row is live again after restore', restored !== null, true);

    await auth.$executeRawUnsafe(`DELETE FROM user_roles WHERE user_id = ?`, victim.id);
    await auth.$executeRawUnsafe(`DELETE FROM role_permissions WHERE role_id = ?`, role.id);
    await auth.$executeRawUnsafe(`DELETE FROM users WHERE id = ?`, victim.id);
    await auth.$executeRawUnsafe(`DELETE FROM roles WHERE id = ?`, role.id);
  } finally {
    console.log('\nCleaning up …');
    await cleanup();
    await app.close();
  }

  console.log(`\n${pass} passed, ${fail} failed.`);
  process.exit(fail === 0 ? 0 : 1);
}

void main();
