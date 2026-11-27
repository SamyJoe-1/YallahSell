/* eslint-disable no-console */
/**
 * Orders of ONE merchant that carry several PRIMARY lines (everything was
 * entered as primary, so the whole COD sits in primary_total and lift is 0).
 *
 * Per order (Payment-ON fee-profile orders, i.e. the ones settled on
 * final − primary):
 *   • the FIRST primary line (lowest id) stays primary, untouched; the primary
 *     total becomes ITS price (picker price × qty — same rule as the order
 *     page: one primary, no up-sell, qty>1 ⇒ selling + (qty−1) × up-sell);
 *   • every other primary line becomes a CROSS-SELL line, keeping sku / qty /
 *     cost; unit price = its up-sell price if one exists, else 0;
 *   • the FINAL price is untouched (an order with no override gets its current
 *     payable stored as the final price, so the customer still pays the same);
 *   • lift = final − primary, grand = final.
   • delivered orders: wallet reversed and re-settled (same epoch, one
 *     transaction, row locked); open orders: projection refreshed.
 *   Returned / cancelled orders get the same line + total fix (no wallet work:
 *   they pay out nothing).
 *   An order is SKIPPED (and reported) when the first line cannot be priced or
 *   the new primary would exceed the final price.
 *
 *   npm run orders:split-primary:dev -- --merchant 132            # DRY RUN
 *   npm run orders:split-primary:dev -- --merchant 132 --apply
 *   docker compose exec backend npm run orders:split-primary -- --merchant 132 [--apply]
 *
 * Idempotent: once converted, an order has a single primary line.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { Prisma } from '../prisma/catalog/generated';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { OrderApplyService, type ApplyContext } from '../orders/order-apply.service';
import { CacheService } from '../cache/cache.service';
import { SellPriceService } from '../pricing/sell-price.service';
import { rollUp, type LineInput } from '../orders/order-money';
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

const ZERO = new Prisma.Decimal(0);
const r2 = (d: Prisma.Decimal): Prisma.Decimal =>
  d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

const SELECT = {
  id: true,
  epoch: true,
  type: true,
  status: true,
  merchantId: true,
  merchantKey: true,
  countryId: true,
  stockManaged: true,
  financeManaged: true,
  deductCost: true,

  feeFree: true,
  feePayerId: true,
  feeProfileId: true,
  primaryTotal: true,
  grandTotal: true,
  finalTotal: true,
  liftTotal: true,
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

interface Plan {
  order: Prisma.OrderGetPayload<{ select: typeof SELECT }>;
  keepId: bigint;
  convert: { id: bigint; skuId: bigint; qty: number; unitPrice: Prisma.Decimal }[];
  newPrimary: Prisma.Decimal;
  final: Prisma.Decimal;
}

async function main(): Promise<void> {
  const i = process.argv.indexOf('--merchant');
  const arg = i >= 0 ? process.argv[i + 1] : undefined;
  if (!arg || !/^\d+$/.test(arg)) throw new Error('--merchant <id> required');
  const merchantId = BigInt(arg);
  const apply = process.argv.includes('--apply');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const db = app.get(CatalogPrismaService);
  const svc = app.get(OrderApplyService);
  const cache = app.get(CacheService);
  const prices = app.get(SellPriceService);

  try {
    console.log('split-primary v3 (returned/cancelled included, rollup sync, diagnostics)');

    // --order <id>: print that order's real lines + totals from the DB and stop.
    const oi = process.argv.indexOf('--order');
    if (oi >= 0 && /^\d+$/.test(process.argv[oi + 1] ?? '')) {
      const id = BigInt(process.argv[oi + 1]);
      const o = await db.order.findFirst({
        where: { id },
        select: {
          id: true,
          merchantId: true,
          status: true,
          type: true,
          financeManaged: true,
          feeProfileId: true,
          primaryTotal: true,
          liftTotal: true,
          grandTotal: true,
          finalTotal: true,
          deletedAt: true,
        },
      });
      console.log(o ?? `order #${id} not found`);
      const lines = await db.orderItem.findMany({
        where: { orderId: id },
        orderBy: { id: 'asc' },
        select: { id: true, kind: true, skuId: true, qty: true, unitCost: true, unitPrice: true },
      });
      for (const l of lines) {
        console.log(`  line ${l.id} ${l.kind} sku ${l.skuId} x${l.qty} cost ${l.unitCost} price ${l.unitPrice}`);
      }
      return;
    }
    const orders = await db.order.findMany({
      where: {
        merchantId,
        deletedAt: null,
        financeManaged: true,
        feeProfileId: { not: null },
        type: { in: ['logistic', 'full_operation'] },
        items: { some: { kind: 'primary' } },
      },
      select: { ...SELECT, items: { select: { id: true, kind: true } } },
      orderBy: { id: 'asc' },
    });
    const multi = orders.filter((o) => o.items.filter((l) => l.kind === 'primary').length > 1);

    // Diagnostic: EVERY order of this merchant with >1 primary line, matched or
    // not, so a "0 found" is never a mystery.
    const everyMulti = await db.orderItem.groupBy({
      by: ['orderId'],
      where: { kind: 'primary', order: { merchantId } },
      _count: { _all: true },
      having: { orderId: { _count: { gt: 1 } } },
    });
    const matched = new Set(multi.map((o) => o.id.toString()));
    const unmatched = everyMulti.filter((g) => !matched.has(g.orderId.toString()));
    if (unmatched.length) {
      const rows = await db.order.findMany({
        where: { id: { in: unmatched.map((g) => g.orderId) } },
        select: {
          id: true,
          status: true,
          type: true,
          financeManaged: true,
          feeProfileId: true,
          deletedAt: true,
        },
      });
      console.log(`Multi-primary orders NOT in scope (${rows.length}):`);
      for (const r of rows) {
        const why: string[] = [];
        if (r.deletedAt) why.push('deleted');
        if (!r.financeManaged) why.push('finance_managed=0');
        if (r.feeProfileId === null) why.push('no fee profile');
        if (r.type !== 'logistic' && r.type !== 'full_operation') why.push(`type ${r.type}`);
        console.log(`  #${r.id} ${r.status} → ${why.join(', ') || 'unknown'}`);
      }
    }

    const plans: Plan[] = [];
    const skipped: string[] = [];
    for (const o of multi) {
      const lines = await db.orderItem.findMany({
        where: { orderId: o.id },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          kind: true,
          skuId: true,
          qty: true,
          unitCost: true,
          sku: { select: { countryId: true } },
        },
      });
      const primaries = lines.filter((l) => l.kind === 'primary');
      const first = primaries[0];
      const priced = await prices.resolvePrimary(
        o.merchantKey,
        first.skuId,
        first.unitCost,
        first.sku.countryId,
      );
      if (!priced.offered) {
        skipped.push(`#${o.id}: first line cannot be priced (${priced.reason})`);
        continue;
      }
      let newPrimary = priced.suggested.mul(first.qty);
      const hasUpSell = lines.some((l) => l.kind === 'up_sell');
      if (!hasUpSell && first.qty > 1) {
        const cfg = await db.productSellPrice.findFirst({
          where: { merchantKey: o.merchantKey, skuId: first.skuId, active: true, deletedAt: null },
          select: { sellPrice: true, upSellPrice: true },
        });
        if (cfg?.sellPrice && cfg.upSellPrice) {
          newPrimary = cfg.sellPrice.add(cfg.upSellPrice.mul(first.qty - 1));
        }
      }
      newPrimary = r2(newPrimary);
      const final = o.finalTotal ?? o.grandTotal;
      if (newPrimary.gt(final)) {
        skipped.push(`#${o.id}: new primary ${newPrimary} exceeds final price ${final}`);
        continue;
      }

      const convert: Plan['convert'] = [];
      for (const l of primaries.slice(1)) {
        const up = await prices.resolve(
          o.merchantKey,
          l.skuId,
          'up_sell',
          l.unitCost,
          l.sku.countryId,
        );
        convert.push({
          id: l.id,
          skuId: l.skuId,
          qty: l.qty,
          unitPrice: up.offered ? up.unitPrice : ZERO,
        });
      }
      plans.push({ order: o, keepId: first.id, convert, newPrimary, final });
    }

    const delivered = plans.filter((p) => p.order.status === 'delivered');
    console.log(
      `${apply ? 'APPLY' : 'DRY RUN'} — merchant #${merchantId}: ${multi.length} multi-primary order(s), ` +
        `${plans.length} to fix (${delivered.length} delivered → re-settle), ${skipped.length} skipped`,
    );
    for (const p of plans) {
      console.log(
        `  #${p.order.id} ${p.order.status}: primary ${p.order.primaryTotal} → ${p.newPrimary}, ` +
          `lift → ${p.final.sub(p.newPrimary)}, final ${p.final} (unchanged), ` +
          `${p.convert.length} line(s) → cross-sell`,
      );
    }
    for (const s of skipped) console.log(`  SKIP ${s}`);
    if (!apply) {
      console.log('\nNothing written. Re-run with --apply.');
      return;
    }

    for (const p of plans) {
      const o = p.order;
      await db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM orders WHERE id = ${o.id} FOR UPDATE`;
          const isDelivered = o.status === 'delivered';
          if (isDelivered) {
            await svc.reverseFinance(tx, { ...o } as ApplyContext);
            await tx.walletTxn.deleteMany({
              where: { orderId: o.id, epoch: o.epoch, kind: 'order', status: 'rejected' },
            });
            await tx.orderPhaseApplied.deleteMany({
              where: { orderId: o.id, epoch: o.epoch, phase: 'finance' },
            });
          }

          for (const c of p.convert) {
            // uq_items_line (order, sku, kind): merge into an existing cross-sell row.
            const existing = await tx.orderItem.findFirst({
              where: { orderId: o.id, skuId: c.skuId, kind: 'cross_sell' },
              select: { id: true, qty: true, unitPrice: true },
            });
            if (existing) {
              const qty = existing.qty + c.qty;
              await tx.orderItem.update({
                where: { id: existing.id },
                data: { qty, lineTotal: (existing.unitPrice ?? ZERO).mul(qty) },
              });
              await tx.orderItem.delete({ where: { id: c.id } });
            } else {
              await tx.orderItem.update({
                where: { id: c.id },
                data: { kind: 'cross_sell', unitPrice: c.unitPrice, lineTotal: c.unitPrice.mul(c.qty) },
              });
            }
          }

          const lines = await tx.orderItem.findMany({
            where: { orderId: o.id },
            select: { kind: true, qty: true, unitCost: true, unitPrice: true },
          });
          const t = rollUp(lines as LineInput[], p.newPrimary, o.deductCost);
          await tx.order.update({
            where: { id: o.id },
            data: {
              primaryTotal: p.newPrimary,
              primaryCostTotal: t.primaryCostTotal,
              liftCostTotal: t.liftCostTotal,
              freeGiftCost: t.freeGiftCost,
              // Final price untouched; the difference is the lift.
              finalTotal: p.final,
              liftTotal: p.final.sub(p.newPrimary),
              grandTotal: p.final,
            },
          });

          const fresh = await tx.order.findFirstOrThrow({ where: { id: o.id }, select: SELECT });
          if (isDelivered) await svc.settleFinance(tx, fresh as ApplyContext, null);
          else if (o.status !== 'returned' && o.status !== 'cancelled') {
            await svc.refreshProjection(tx, fresh as ApplyContext);
          } // returned / cancelled: nothing is paid out, so no wallet work
          console.log(`fixed #${o.id}: primary ${p.newPrimary}, lift ${p.final.sub(p.newPrimary)}, final ${p.final}`);
        },
        { timeout: 30_000 },
      );
    }

    for (const p of plans) await cache.del(orderCacheKey(p.order.id), orderFinKey(p.order.id));
    for (const ns of [ORDER_LIST_NS, ORDER_COUNTS_NS, WALLET_LIST_NS, INVOICES_LIST_NS, REPORTS_CACHE_NS]) {
      await cache.bumpVersion(ns);
    }
    // The three money cards above the queue read the rollup table, not orders.
    await app.get(OrderMoneyRollupService).syncMany(plans.map((p) => p.order.id));
    // Verify: re-read what was written.
    for (const p of plans) {
      const v = await db.order.findFirstOrThrow({
        where: { id: p.order.id },
        select: { id: true, primaryTotal: true, liftTotal: true, finalTotal: true, grandTotal: true },
      });
      const prim = await db.orderItem.count({ where: { orderId: v.id, kind: 'primary' } });
      const ok =
        prim === 1 &&
        v.primaryTotal.add(v.liftTotal).equals(v.finalTotal ?? v.grandTotal) &&
        v.grandTotal.equals(p.final);
      console.log(
        `VERIFY #${v.id}: ${ok ? 'OK' : 'MISMATCH'} primary ${v.primaryTotal} + lift ${v.liftTotal} = final ${v.finalTotal} (primary lines: ${prim})`,
      );
    }
    console.log('\nDone. Caches invalidated.');
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
