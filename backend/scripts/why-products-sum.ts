import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { Prisma } from '../src/prisma/catalog/generated';
import { MARGIN_LOCAL_EXPR, ORDER_FEES_JOIN } from '../src/reports/reports.sql';
async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const rows = await db.$queryRaw<Array<{ product_id: number; margin: unknown }>>(Prisma.sql`
    SELECT oi.product_id, SUM(oi.w * ${MARGIN_LOCAL_EXPR}) margin
      FROM (SELECT d.order_id, d.product_id, 1 / c.n AS w
              FROM (SELECT DISTINCT order_id, product_id FROM order_items) d
              JOIN (SELECT order_id, COUNT(DISTINCT product_id) n FROM order_items GROUP BY order_id) c ON c.order_id = d.order_id) oi
      JOIN orders o ON o.id = oi.order_id ${ORDER_FEES_JOIN}
     WHERE o.merchant_id = 47 AND o.deleted_at IS NULL GROUP BY oi.product_id`);
  const sum = rows.reduce((s, r) => s + Number(r.margin), 0);
  console.log(rows.map((r) => `${r.product_id}: ${Number(r.margin).toFixed(2)}`).join('\n'));
  console.log(`SUM OF PRODUCT ROWS = ${sum.toFixed(2)}   (total margin / wallet = 10042.00)`);
  await app.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
