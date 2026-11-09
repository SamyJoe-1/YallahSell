/** READ-ONLY: Reports Margin profit vs wallet (Total Orders − Total Fees), EVERY finance merchant, lifetime. */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { Prisma } from '../src/prisma/catalog/generated';
import { WalletService } from '../src/wallet/wallet.service';
import { MARGIN_LOCAL_EXPR, MARGIN_BASE_EXPR, ORDER_FEES_JOIN } from '../src/reports/reports.sql';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const wallet = app.get(WalletService);
  const ids = await db.$queryRaw<Array<{ id: bigint }>>`
    SELECT DISTINCT merchant_id AS id FROM orders WHERE finance_managed = 1 AND deleted_at IS NULL`;
  let bad = 0;
  for (const { id } of ids) {
    const ov = await wallet.overview({ id: 1n, canViewAll: true } as never, id.toString());
    const [m] = await db.$queryRaw<Array<{ l: unknown; b: unknown }>>(Prisma.sql`
      SELECT SUM(${MARGIN_LOCAL_EXPR}) AS l, SUM(${MARGIN_BASE_EXPR}) AS b
        FROM orders o ${ORDER_FEES_JOIN}
       WHERE o.merchant_id = ${id} AND o.deleted_at IS NULL AND o.finance_managed = 1`);
    // Wallet net in USD = Total Orders(paid) base − fees base
    const walletBase = Number(ov.estimatedBase) - Number(ov.feesBase);
    const walletLocal = Number(ov.estimatedLocal) - Number(ov.feesLocal);
    const sameCur = ov.estimatedCurrency === ov.feesCurrency;
    const diffBase = Number(m.b) - walletBase;
    const ok = Math.abs(diffBase) < 0.05 && (!sameCur || Math.abs(Number(m.l) - walletLocal) < 0.05);
    if (!ok) bad++;
    console.log(
      `${ok ? 'OK  ' : 'DIFF'} merchant ${id}: reports ${Number(m.l).toFixed(2)} ${ov.estimatedCurrency} / $${Number(m.b).toFixed(2)}  wallet ${walletLocal.toFixed(2)} / $${walletBase.toFixed(2)}`,
    );
  }
  console.log(`\n${ids.length} merchants, ${bad} different`);
  await app.close();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
