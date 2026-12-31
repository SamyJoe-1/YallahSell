/**
 * The picked products of an integration (Integrations ▸ Products).
 *
 *   nothing picked → ALL products (null): every order goes the usual way.
 *   picked         → SPECIFIC products. An order with NONE of them is stored as `ignored`; an
 *                    order with SOME of them is processed and fails on the SKU that is not picked.
 *
 * Cache policy: `int:skus:{integrationId}` = the picked SKU codes ([] = all products), 30 days.
 * Rewritten when the integration is saved and when a product it picked is saved (its SKU code can
 * change). A missing key builds itself on the next request, so a webhook pays one Redis GET.
 */
import type { CacheService } from '../cache/cache.service';
import type { CatalogPrismaService } from '../prisma/catalog-prisma.service';

const TTL_SEC = 30 * 86_400;
const keyOf = (integrationId: string): string => `int:skus:${integrationId}`;
// MySQL matches SKU codes without case, so a code in another case is the same picked SKU.
const norm = (code: string): string => code.trim().toLowerCase();

async function fromDb(db: CatalogPrismaService, integrationId: string): Promise<string[]> {
  const rows = await db.integrationProduct.findMany({
    where: { integrationId },
    select: { sku: { select: { skuList: { select: { code: true } } } } },
  });
  return [...new Set(rows.map((r) => norm(r.sku.skuList.code)))];
}

/** Null = all products. Otherwise "is this SKU code picked?". */
export async function pickedSkus(
  db: CatalogPrismaService,
  cache: CacheService,
  integrationId: string,
): Promise<((code: string) => boolean) | null> {
  const codes = await cache.getOrLoad(keyOf(integrationId), TTL_SEC, () => fromDb(db, integrationId));
  if (codes.length === 0) return null;
  const set = new Set(codes);
  return (code) => set.has(norm(code));
}

/** After COMMIT of an integration save. Writes the new list straight into Redis. */
export async function refreshPickedSkus(
  db: CatalogPrismaService,
  cache: CacheService,
  integrationId: string,
): Promise<void> {
  // Dropped first: if the read below fails, the next request rebuilds instead of using the old list.
  await cache.del(keyOf(integrationId));
  await cache.set(keyOf(integrationId), await fromDb(db, integrationId), TTL_SEC);
}

/** After COMMIT of a product save: its SKU codes may have changed. */
export async function dropPickedSkusOfProduct(
  db: CatalogPrismaService,
  cache: CacheService,
  productId: number,
): Promise<void> {
  const rows = await db.integrationProduct.findMany({
    where: { sku: { productId } },
    distinct: ['integrationId'],
    select: { integrationId: true },
  });
  await cache.del(...rows.map((r) => keyOf(r.integrationId)));
}
