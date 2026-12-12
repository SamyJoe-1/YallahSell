import { PrismaClient } from '../src/prisma/catalog/generated';
const db = new PrismaClient() as any;
(async () => {
  const p = await db.product.findUnique({ where: { id: 1216 }, select: { id: true, perishable: true } });
  const skus = await db.productSku.findMany({ where: { productId: 1216, deletedAt: null }, select: { id: true, skuListId: true, ownerKey: true, stock: true, expiredStock: true } });
  const lists = await db.skuList.findMany({ where: { id: { in: skus.map((s: any) => s.skuListId) } }, select: { id: true, stock: true } });
  const batches = await db.stockBatch.findMany({ where: { productSkuId: { in: skus.map((s: any) => s.id) } } });
  const tr = await db.perishableTracker.findMany({ where: { productSkuId: { in: skus.map((s: any) => s.id) } } });
  console.log(JSON.stringify({ p, skus, lists, batches, tr }, (_k, v) => typeof v === 'bigint' ? v.toString() : v, 1));
  await db.$disconnect();
})();
