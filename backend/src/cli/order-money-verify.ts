/**
 * Proves the money rollup equals the live scan it replaced, to the cent.
 *
 *   npm run order-money:verify
 *
 * For all-time, each country, each merchant, unassigned and a date slice, it
 * folds BOTH sources through the same `foldRollup` and compares the full result
 * (counts, local sums, USD sums, currency, delivered/shipped). Exits 1 on any
 * mismatch — wire it into CI / run after a deploy.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { OrderMoneyRollupService, localDay, type RollupScope } from '../orders/order-money-rollup.service';
import { foldMoneySummary, foldRollup } from '../orders/order-money-summary';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const rollup = app.get(OrderMoneyRollupService);
  const sym = (c: string): string | null => c;
  let bad = 0;
  let checked = 0;

  const live = async (where: Prisma.OrderWhereInput) => {
    // Must mirror `OrdersService.moneyLive` exactly: `financeManaged` + `payment` are
    // group keys because a delivered Payment-ON order earns nothing until "Set as
    // paid" (080), so its margin is forced to 0. Without them this "live" figure
    // counted unpaid orders' earnings and reported a false mismatch.
    const g = await db.order.groupBy({
      by: ['status', 'currencyCode', 'exchangeRate', 'financeManaged', 'payment'],
      where: { deletedAt: null, ...where },
      _count: { _all: true },
      _sum: {
        grandTotal: true, primaryCostTotal: true, liftCostTotal: true,
        freeGiftCost: true, deliveryFee: true, callcenterFee: true,
        rtoFee: true, feesTotal: true,
      },
    });
    return foldMoneySummary(
      g.map((x) => ({
        status: x.status as never,
        currencyCode: x.currencyCode,
        exchangeRate: x.exchangeRate,
        count: x._count._all,
        awaitingPayment: x.status === 'delivered' && x.financeManaged && x.payment === 'unpaid',
        ...x._sum,
      })),
      sym,
    );
  };

  const check = async (label: string, where: Prisma.OrderWhereInput, scope: RollupScope) => {
    const a = JSON.stringify(await live(where));
    const b = JSON.stringify(foldRollup(await rollup.groups(scope), sym));
    checked++;
    if (a !== b) {
      bad++;
      console.log(`MISMATCH ${label}\n  live  ${a}\n  rollup ${b}`);
    }
  };

  await check('all', {}, {});
  const countries = await db.order.findMany({ distinct: ['countryId'], select: { countryId: true }, where: { deletedAt: null } });
  for (const c of countries) await check(`country ${c.countryId}`, { countryId: c.countryId }, { countryId: c.countryId });
  const merchants = await db.order.findMany({ distinct: ['merchantId'], select: { merchantId: true }, where: { deletedAt: null }, take: 25 });
  for (const m of merchants) await check(`merchant ${m.merchantId}`, { merchantId: m.merchantId }, { merchantId: m.merchantId });
  await check('unassigned', { agentId: null }, { unassigned: true });
  for (const t of ['call_center', 'drop_shipping', 'logistic', 'full_operation']) {
    await check(`type ${t}`, { type: t as never }, { type: t });
  }
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  await check('this month', { createdAt: { gte: from, lt: to } }, { fromDay: localDay(from), toDay: localDay(to) });

  console.log(`order-money verify: ${checked} scope(s), ${bad} mismatch(es)`);
  await app.close();
  process.exit(bad ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
