/**
 * READ-ONLY: wallet cards vs the Reports money figures for ONE merchant.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/reconcile-wallet-vs-reports.ts <merchantId>
 *
 * Uses the app's own WalletService.overview (cache bypassed) and the EXACT
 * Reports SQL expressions (reports.sql.ts), lifetime, grouped by currency.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { Prisma } from '../src/prisma/catalog/generated';
import { WalletService } from '../src/wallet/wallet.service';
import {
  MARGIN_LOCAL_EXPR,
  ORDER_FEES_JOIN,
  REVENUE_LOCAL_EXPR,
} from '../src/reports/reports.sql';

async function main(): Promise<void> {
  const merchant = BigInt(process.argv[2] ?? '47');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const wallet = app.get(WalletService);
  // Real cache on purpose: this is exactly what the wallet page serves.

  const ov = await wallet.overview({ id: 1n, canViewAll: true } as never, merchant.toString());
  console.log(`\nWALLET (merchant ${merchant}, lifetime)`);
  console.log(JSON.stringify(ov, null, 2));

  const rows = await db.$queryRaw<
    Array<Record<string, unknown>>
  >(Prisma.sql`
    SELECT o.currency_code,
           o.payment,
           o.finance_managed,
           COUNT(*) AS orders,
           SUM(${REVENUE_LOCAL_EXPR}) AS revenue,
           SUM(${MARGIN_LOCAL_EXPR}) AS margin,
           SUM(o.primary_cost_total + o.lift_cost_total + o.free_gift_cost) AS product_cost,
           SUM(o.delivery_fee + o.callcenter_fee + o.rto_fee) AS op_fees,
           SUM(COALESCE(ff.fees, 0)) AS profile_fees,
           SUM(COALESCE(o.fees_total, 0)) AS fees_total,
           SUM(o.finance_settled_at IS NOT NULL) AS settled,
           SUM(o.type = 'drop_shipping') AS dropship,
           SUM(o.fee_profile_id IS NOT NULL) AS with_profile
      FROM orders o
      ${ORDER_FEES_JOIN}
     WHERE o.merchant_id = ${merchant} AND o.deleted_at IS NULL AND o.status = 'delivered'
     GROUP BY o.currency_code, o.payment, o.finance_managed
     ORDER BY o.currency_code, o.payment`);
  console.log('\nREPORTS (delivered, lifetime) — exact reports.sql expressions');
  console.table(rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v)]))));

  const led = await db.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
    SELECT o.status, o.currency_code, COUNT(DISTINCT o.id) AS orders,
           -SUM(l.amount) AS ledger_fees
      FROM order_ledger l JOIN orders o ON o.id = l.order_id
     WHERE l.user_id = ${merchant} AND l.account = 'fees'
     GROUP BY o.status, o.currency_code`);
  console.log('\nWALLET fee ledger rows by ORDER STATUS');
  console.table(led.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v)]))));

  const ret = await db.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
    SELECT o.currency_code, o.payment, COUNT(*) AS orders,
           SUM(o.rto_fee) AS rto_fee, SUM(COALESCE(o.fees_total,0)) AS fees_total,
           SUM(COALESCE(ff.fees,0)) AS profile_fees,
           SUM(o.primary_cost_total + o.lift_cost_total + o.free_gift_cost + o.delivery_fee + o.callcenter_fee) AS other_costs
      FROM orders o ${ORDER_FEES_JOIN}
     WHERE o.merchant_id = ${merchant} AND o.deleted_at IS NULL AND o.status = 'returned'
     GROUP BY o.currency_code, o.payment`);
  console.log('\nRETURNED orders — which column equals the wallet return fees?');
  console.table(ret.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v)]))));

  const [m] = await db.$queryRaw<Array<{ margin: unknown }>>(Prisma.sql`
    SELECT SUM(${MARGIN_LOCAL_EXPR}) AS margin
      FROM orders o ${ORDER_FEES_JOIN}
     WHERE o.merchant_id = ${merchant} AND o.deleted_at IS NULL`);
  const walletNet = Number(ov.estimatedLocal) - Number(ov.feesLocal);
  console.log(
    `\nMATCH?  Reports Margin profit = ${String(m.margin)}   |   Wallet Total Orders − Total Fees = ${walletNet.toFixed(2)}   →   ${
      Number(m.margin).toFixed(2) === walletNet.toFixed(2) ? 'IDENTICAL' : 'DIFFERENT'
    }`,
  );

  await app.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
