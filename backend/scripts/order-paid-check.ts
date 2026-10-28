/**
 * 080 sanity: backfill is right and the e2e rollback left nothing behind.
 *   npx ts-node -r tsconfig-paths/register scripts/order-paid-check.ts
 * Read-only.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const db = app.get(CatalogPrismaService);
  const rows = await db.$queryRaw<
    Array<{ status: string; finance_managed: number; payment: string; n: bigint }>
  >`SELECT status, finance_managed, payment, COUNT(*) AS n FROM orders
     WHERE status = 'delivered' GROUP BY status, finance_managed, payment`;
  console.log('delivered orders by (finance_managed, payment):');
  for (const r of rows) console.log(`  fm=${r.finance_managed} payment=${r.payment}  ${r.n}`);
  const bad = await db.order.count({
    where: { payment: 'paid', OR: [{ status: { not: 'delivered' } }, { financeManaged: false }] },
  });
  console.log(`payment=paid on a non-delivered / Payment-off order (should be 0): ${bad}`);
  const leaked = await db.order.count({ where: { epoch: { gte: 900 } } });
  console.log(`rows left on a test epoch (should be 0): ${leaked}`);
  await app.close();
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
