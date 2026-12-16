/* eslint-disable no-console */
/**
 * ONE command to fix a merchant after their fee profile became
 * "Payment ON + Deduct product cost OFF":
 *
 *   1. every live SKU of the merchant → cross-sell mode (default: opened)
 *   2. every EXISTING logistic / full-operation order whose fee profile has
 *      payment=1 but whose frozen snapshot disagrees (finance_managed / deduct_cost)
 *      is brought in line with the profile, its cost rollups recomputed, and
 *      — if already delivered — its wallet settlement reversed and re-settled
 *      so the wallet shows profit = COD − fees. Open orders only get the flags,
 *      rollups and projection refreshed.
 *   3. NEW orders need nothing: they freeze profile.deduct_cost at creation.
 *
 *   docker compose exec backend npm run merchant:fix-cost -- --merchant 132            # DRY RUN
 *   docker compose exec backend npm run merchant:fix-cost -- --merchant 132 --apply    # do it
 *   ... --mode selective   (default opened)      ... --skip-skus   ... --skip-orders
 *
 * Idempotent: a fixed order no longer matches the scope. Per-order transaction,
 * same epoch, stock untouched, row locked FOR UPDATE.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { Prisma } from '../prisma/catalog/generated';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { OrderApplyService, type ApplyContext } from '../orders/order-apply.service';
import { CacheService } from '../cache/cache.service';
import { SellPriceService } from '../pricing/sell-price.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { applyFinalPrice, rollUp, type LineInput } from '../orders/order-money';
import {
  ORDER_LIST_NS,
  ORDER_COUNTS_NS,
  REPORTS_CACHE_NS,
  orderCacheKey,
  orderFinKey,
} from '../orders/orders.cache';
import { OrderMoneyRollupService } from '../orders/order-money-rollup.service';
import { WALLET_LIST_NS } from '../wallet/wallet.cache';
import { INVOICES_LIST_NS } from '../invoices/invoices.cache';

const SELECT = {
  id: true,
  epoch: true,
  type: true,
  status: true,
  merchantId: true,
  countryId: true,
  stockManaged: true,
  financeManaged: true,
  deductCost: true,

  feeFree: true,
  feePayerId: true,
  feeProfileId: true,
  primaryTotal: true,
  deliveryFee: true,
  rtoFee: true,
  callcenterFee: true,
  currencyCode: true,
  exchangeRate: true,
  payment: true,
  marketerPrimaryNet: true,
  marketerLiftNet: true,
  companyLiftNet: true,
  feesTotal: true,
} as const;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const merchantArg = arg('merchant');
  if (!merchantArg || !/^\d+$/.test(merchantArg)) throw new Error('--merchant <id> required');
  const merchantId = BigInt(merchantArg);
  const mode = (arg('mode') ?? 'opened').toLowerCase();
  if (mode !== 'opened' && mode !== 'selective') throw new Error('--mode opened | selective');
  const apply = process.argv.includes('--apply');
  const skipSkus = process.argv.includes('--skip-skus');
  const skipOrders = process.argv.includes('--skip-orders');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const db = app.get(CatalogPrismaService);
  const svc = app.get(OrderApplyService);
  const cache = app.get(CacheService);

  try {
    console.log(`${apply ? 'APPLY' : 'DRY RUN'} — merchant #${merchantId}\n`);

    // ── 1. SKUs ────────────────────────────────────────────────────────────
    if (!skipSkus) {
      const skus = await db.productSku.findMany({
        where: { merchantId, deletedAt: null, NOT: { crossSellMode: mode } },
        select: { id: true },
      });
      console.log(`[SKUs] ${skus.length} to switch → ${mode}`);
      if (apply && skus.length) {
        const ids = skus.map((s) => s.id);
        await db.productSku.updateMany({ where: { id: { in: ids } }, data: { crossSellMode: mode } });
        await app.get(SellPriceService).invalidateMany(merchantId, ids);
        await Promise.all(['catalog', 'admincount', 'export'].map((n) => cache.bumpVersion(n)));
        app.get(StorefrontPublisherService).publish(['catalog']);
      }
    }

    // ── 2. Orders ──────────────────────────────────────────────────────────
    if (skipOrders) return;
    const profiles = await db.profileFee.findMany({
      where: { payment: true },
      select: { id: true, deductCost: true },
    });
    const profDeduct = new Map(profiles.map((p) => [p.id.toString(), p.deductCost]));

    const candidates = await db.order.findMany({
      where: {
        merchantId,
        deletedAt: null,
        type: { in: ['logistic', 'full_operation'] },
        feeProfileId: { in: profiles.map((p) => p.id) },
      },
      select: SELECT,
      orderBy: { id: 'asc' },
    });
    const orders = candidates.filter(
      (o) =>
        !o.financeManaged || o.deductCost !== profDeduct.get(o.feeProfileId!.toString()),
    );
    const delivered = orders.filter((o) => o.status === 'delivered');
    const rest = orders.filter((o) => o.status !== 'delivered');
    console.log(
      `[Orders] ${orders.length} out of sync (${delivered.length} delivered → reverse + re-settle, ` +
        `${rest.length} other → flags/rollups)`,
    );
    for (const o of orders) {
      console.log(
        `  #${o.id} ${o.status} finance=${o.financeManaged ? 1 : 0} deduct=${o.deductCost ? 1 : 0} ` +
          `→ deduct=${profDeduct.get(o.feeProfileId!.toString()) ? 1 : 0}`,
      );
    }
    if (!apply) {
      console.log('\nNothing written. Re-run with --apply.');
      return;
    }

    /** Align the frozen snapshot + cost rollups with the profile (inside tx). */
    const align = async (tx: Prisma.TransactionClient, id: bigint, deduct: boolean): Promise<void> => {
      const ord = await tx.order.findUniqueOrThrow({ where: { id }, select: { primaryTotal: true, finalTotal: true } });
      const lines = await tx.orderItem.findMany({
        where: { orderId: id },
        select: { kind: true, qty: true, unitCost: true, unitPrice: true },
      });
      const t = applyFinalPrice(rollUp(lines as LineInput[], ord.primaryTotal, deduct), ord.primaryTotal, ord.finalTotal);
      await tx.order.update({
        where: { id },
        data: {
          financeManaged: true,
          deductCost: deduct,
          primaryCostTotal: t.primaryCostTotal,
          liftTotal: t.liftTotal,
          grandTotal: t.grandTotal,
          liftCostTotal: t.liftCostTotal,
          freeGiftCost: t.freeGiftCost,
        },
      });
    };

    for (const o of rest) {
      const deduct = profDeduct.get(o.feeProfileId!.toString()) ?? true;
      await db.$transaction(async (tx) => {
        await align(tx, o.id, deduct);
        await svc.refreshProjection(tx, { ...o, financeManaged: true, deductCost: deduct } as ApplyContext);
      });
      console.log(`aligned #${o.id} (${o.status})`);
    }

    for (const o of delivered) {
      const deduct = profDeduct.get(o.feeProfileId!.toString()) ?? true;
      await db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM orders WHERE id = ${o.id} FOR UPDATE`;
          await svc.reverseFinance(tx, { ...o } as ApplyContext);
          await tx.walletTxn.deleteMany({
            where: { orderId: o.id, epoch: o.epoch, kind: 'order', status: 'rejected' },
          });
          await tx.orderPhaseApplied.deleteMany({
            where: { orderId: o.id, epoch: o.epoch, phase: 'finance' },
          });
          await align(tx, o.id, deduct);
          const fresh = await tx.order.findFirstOrThrow({ where: { id: o.id }, select: SELECT });
          await svc.settleFinance(tx, fresh as ApplyContext, null);
          const after = await tx.order.findFirstOrThrow({
            where: { id: o.id },
            select: { marketerPrimaryNet: true, feesTotal: true },
          });
          console.log(`re-settled #${o.id}: primaryNet ${after.marketerPrimaryNet} − fees ${after.feesTotal}`);
        },
        { timeout: 30_000 },
      );
    }

    for (const o of orders) await cache.del(orderCacheKey(o.id), orderFinKey(o.id));
    for (const ns of [ORDER_LIST_NS, ORDER_COUNTS_NS, WALLET_LIST_NS, INVOICES_LIST_NS, REPORTS_CACHE_NS]) {
      await cache.bumpVersion(ns);
    }
    // The three money cards above the queue read the rollup table, not orders.
    await app.get(OrderMoneyRollupService).syncMany(orders.map((o) => o.id));
    console.log('\nDone. Caches invalidated.');
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
