import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { AppException } from '../common/errors/app.exception';
import { WalletWriteService } from '../wallet/wallet-write.service';

const D = Prisma.Decimal;
/** Free store orders per Cairo day, for every merchant on every plan. */
export const FREE_PER_DAY = 10;
/** Over-quota price when the merchant has no plan (USD per order). */
export const DEFAULT_RATE = new D('0.01');
const PERIOD_MS = 30 * 86_400_000;
const BATCH = 2000;

type Plan = 'per_order' | 'monthly';

/** YYYY-MM-DD of `d` on the Cairo calendar (the free-10 window). */
export function cairoDay(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export interface BillingOverview {
  plan: 'default' | Plan;
  amount: string;
  rate: string;
  nextChargeAt: Date | null;
  startedAt: Date | null;
  freePerDay: number;
  todayOrders: number;
  todayFree: number;
  monthFees: string;
  totalFees: string;
  charges: {
    id: string;
    kind: 'orders' | 'monthly';
    plan: string;
    amount: string;
    orders: number;
    freeOrders: number;
    note: string;
    createdAt: Date;
  }[];
}

/**
 * Store billing (105).
 *
 *  - `enqueue` runs on every store-sourced order (one INSERT IGNORE, no wallet).
 *  - `processQueue` (hourly) validates the queue, spends the free 10/day, and
 *    posts ONE wallet charge per merchant per run.
 *  - `renewMonthly` (hourly) charges monthly plans that are due.
 *  - `setPlan` is the staff action.
 * Cache policy: none — queue/plan/history are write-heavy, tiny per merchant,
 * read by PK/index; the wallet cards it moves are invalidated by the wallet.
 */
@Injectable()
export class StoreBillingService {
  private readonly log = new Logger(StoreBillingService.name);
  private running = false;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly wallet: WalletWriteService,
  ) {}

  // ── Queue ─────────────────────────────────────────────────────────────────

  /** Fire-and-forget safe: never throws into the order path. */
  async enqueue(merchantId: bigint, orderId: bigint): Promise<void> {
    try {
      await this.db.$executeRaw`
        INSERT IGNORE INTO store_fee_queue (merchant_id, order_id, day)
        VALUES (${merchantId}, ${orderId}, ${cairoDay()})`;
    } catch (e) {
      this.log.error(`enqueue order ${orderId} failed: ${(e as Error).message}`);
    }
  }

  // ── Hourly job ────────────────────────────────────────────────────────────

  async runHourly(): Promise<{ merchants: number; charged: number; renewed: number }> {
    if (this.running) return { merchants: 0, charged: 0, renewed: 0 };
    this.running = true;
    try {
      const q = await this.processQueue();
      const renewed = await this.renewMonthly();
      return { ...q, renewed };
    } finally {
      this.running = false;
    }
  }

  async processQueue(): Promise<{ merchants: number; charged: number }> {
    let merchants = 0;
    let charged = 0;
    // Merchants that have pending rows. Loop until drained (bounded passes).
    for (let pass = 0; pass < 50; pass++) {
      const ids = await this.db.$queryRaw<{ merchant_id: bigint }[]>`
        SELECT DISTINCT merchant_id FROM store_fee_queue
         WHERE processed_at IS NULL LIMIT ${BATCH}`;
      if (!ids.length) break;
      for (const m of ids) {
        try {
          const c = await this.processMerchant(BigInt(m.merchant_id));
          merchants++;
          if (c) charged++;
        } catch (e) {
          this.log.error(`store fees merchant ${m.merchant_id}: ${(e as Error).message}`);
          // Leave rows pending; next hour retries. Break the pass to avoid a spin.
          return { merchants, charged };
        }
      }
    }
    return { merchants, charged };
  }

  /** One merchant, one transaction: validate → spend free → charge. */
  private async processMerchant(merchantId: bigint): Promise<boolean> {
    const result = await this.db.$transaction(
      async (tx) => {
        // Lock this merchant's pending rows; a concurrent run waits and then
        // finds them processed.
        const rows = await tx.$queryRaw<
          { id: bigint; order_id: bigint; day: Date; valid: number }[]
        >`SELECT q.id, q.order_id, q.day,
                 (o.id IS NOT NULL AND o.deleted_at IS NULL
                  AND o.status NOT IN ('cancelled','duplicated')) AS valid
            FROM store_fee_queue q
            LEFT JOIN orders o ON o.id = q.order_id
           WHERE q.merchant_id = ${merchantId} AND q.processed_at IS NULL
           ORDER BY q.day, q.order_id
           LIMIT ${BATCH}
           FOR UPDATE OF q`;
        if (!rows.length) return null;

        const validIds = rows.filter((r) => Number(r.valid) === 1).map((r) => r.id);
        const dropIds = rows.filter((r) => Number(r.valid) !== 1).map((r) => r.id);
        if (validIds.length)
          await tx.$executeRaw`UPDATE store_fee_queue SET processed_at = NOW(), counted = 1 WHERE id IN (${Prisma.join(validIds)})`;
        if (dropIds.length)
          await tx.$executeRaw`UPDATE store_fee_queue SET processed_at = NOW(), counted = 0 WHERE id IN (${Prisma.join(dropIds)})`;

        // Valid orders per day in this batch.
        const perDay = new Map<string, number>();
        for (const r of rows) {
          if (Number(r.valid) !== 1) continue;
          const day = cairoDayOfDate(r.day);
          perDay.set(day, (perDay.get(day) ?? 0) + 1);
        }

        const sub = await tx.storeSubscription.findUnique({ where: { merchantId } });
        const monthly = sub?.plan === 'monthly';
        const rate = sub?.plan === 'per_order' ? sub.amount : DEFAULT_RATE;

        let total = new D(0);
        let extraOrders = 0;
        let validTotal = 0;
        const lines: string[] = [];
        for (const [day, n] of [...perDay].sort()) {
          await tx.$executeRaw`
            INSERT INTO store_fee_days (merchant_id, day, counted) VALUES (${merchantId}, ${day}, 0)
            ON DUPLICATE KEY UPDATE counted = counted`;
          const [cur] = await tx.$queryRaw<{ counted: number }[]>`
            SELECT counted FROM store_fee_days WHERE merchant_id = ${merchantId} AND day = ${day} FOR UPDATE`;
          const before = Number(cur?.counted ?? 0);
          const after = before + n;
          await tx.$executeRaw`UPDATE store_fee_days SET counted = ${after} WHERE merchant_id = ${merchantId} AND day = ${day}`;
          validTotal += n;
          const over = Math.max(0, after - FREE_PER_DAY) - Math.max(0, before - FREE_PER_DAY);
          if (over > 0 && !monthly) {
            extraOrders += over;
            total = total.add(rate.mul(over));
            lines.push(`${day}: ${after} orders, ${FREE_PER_DAY} free, ${over} × $${rate.toFixed(2)}`);
          } else if (over > 0 && monthly) {
            lines.push(`${day}: ${after} orders, covered by monthly plan`);
          }
        }
        const amount = total.toDecimalPlaces(2, D.ROUND_HALF_UP);
        if (amount.lte(0)) return { charged: false, merchantId };

        const planName = sub ? (sub.plan as Plan) : 'default';
        const note =
          `Store orders fee — ${planName === 'default' ? 'no plan (10 free/day, then $0.01 each)' : `per-order plan ($${rate.toFixed(2)} each after ${FREE_PER_DAY} free/day)`}. ` +
          `${validTotal} new orders, ${extraOrders} charged. ${lines.join('; ')}`;
        const txnId = await this.wallet.chargeStoreFee(tx, { userId: merchantId, amountBase: amount, note });
        await tx.storeFeeCharge.create({
          data: {
            merchantId,
            kind: 'orders',
            plan: planName === 'default' ? 'standard' : planName,
            amount,
            orders: validTotal,
            freeOrders: validTotal - extraOrders,
            rate,
            walletTxnId: txnId,
            note: note.slice(0, 500),
          },
        });
        return { charged: true, merchantId };
      },
      { timeout: 30_000 },
    );
    if (result?.charged) await this.wallet.afterStoreFee(merchantId);
    return !!result?.charged;
  }

  async renewMonthly(): Promise<number> {
    const due = await this.db.storeSubscription.findMany({
      where: { plan: 'monthly', nextChargeAt: { lte: new Date() } },
      select: { merchantId: true },
      take: BATCH,
    });
    let n = 0;
    for (const s of due) {
      try {
        n += await this.renewOne(s.merchantId);
      } catch (e) {
        this.log.error(`monthly renew ${s.merchantId}: ${(e as Error).message}`);
      }
    }
    return n;
  }

  private async renewOne(merchantId: bigint): Promise<number> {
    const done = await this.db.$transaction(
      async (tx) => {
        const [lock] = await tx.$queryRaw<{ next_charge_at: Date | null }[]>`
          SELECT next_charge_at FROM store_subscriptions
           WHERE merchant_id = ${merchantId} AND plan = 'monthly' FOR UPDATE`;
        if (!lock?.next_charge_at || lock.next_charge_at.getTime() > Date.now()) return 0;
        const sub = await tx.storeSubscription.findUniqueOrThrow({ where: { merchantId } });
        let next = lock.next_charge_at.getTime();
        let count = 0;
        // One charge per missed period (server down for a while), capped.
        while (next <= Date.now() && count < 12) {
          const periodStart = new Date(next);
          await this.chargeMonthly(tx, merchantId, sub.amount, periodStart);
          next += PERIOD_MS;
          count++;
        }
        await tx.storeSubscription.update({
          where: { merchantId },
          data: { nextChargeAt: new Date(next) },
        });
        return count;
      },
      { timeout: 30_000 },
    );
    if (done) await this.wallet.afterStoreFee(merchantId);
    return done;
  }

  private async chargeMonthly(
    tx: Prisma.TransactionClient,
    merchantId: bigint,
    amount: Prisma.Decimal,
    periodStart: Date,
  ): Promise<void> {
    const amt = amount.toDecimalPlaces(2, D.ROUND_HALF_UP);
    if (amt.lte(0)) return;
    const end = new Date(periodStart.getTime() + PERIOD_MS);
    const note = `Monthly store subscription — $${amt.toFixed(2)} for ${cairoDay(periodStart)} to ${cairoDay(end)} (unlimited store orders).`;
    const txnId = await this.wallet.chargeStoreFee(tx, { userId: merchantId, amountBase: amt, note });
    await tx.storeFeeCharge.create({
      data: {
        merchantId,
        kind: 'monthly',
        plan: 'monthly',
        amount: amt,
        walletTxnId: txnId,
        note,
      },
    });
  }

  // ── Staff action ──────────────────────────────────────────────────────────

  /** `plan = null` returns the merchant to the default plan. */
  async setPlan(
    merchantId: bigint,
    plan: Plan | null,
    amount: string | null,
    actorId: bigint,
  ): Promise<void> {
    if (plan === null) {
      await this.db.storeSubscription.deleteMany({ where: { merchantId } });
      return;
    }
    const amt = new D(amount ?? '0');
    if (amt.lt(0) || amt.decimalPlaces() > 2) {
      throw AppException.validation('Amount must be a positive USD value with at most 2 decimals.');
    }
    if (plan === 'per_order' && amt.lt('0.01')) {
      throw AppException.validation('A per-order price must be at least $0.01.');
    }
    const charged = await this.db.$transaction(async (tx) => {
      const store = await tx.merchantStore.findUnique({ where: { merchantId }, select: { id: true } });
      if (!store) throw AppException.notFound('This merchant has no store.');
      const cur = await tx.storeSubscription.findUnique({ where: { merchantId } });
      const unchanged = cur && cur.plan === plan && cur.amount.equals(amt);
      if (unchanged) return false;
      const now = new Date();
      const sameMonthly = cur?.plan === 'monthly' && plan === 'monthly';
      await tx.storeSubscription.upsert({
        where: { merchantId },
        create: {
          merchantId,
          plan,
          amount: amt,
          startedAt: now,
          nextChargeAt: plan === 'monthly' ? new Date(now.getTime() + PERIOD_MS) : null,
          setBy: actorId,
        },
        update: {
          plan,
          amount: amt,
          // Only a NEW monthly period restarts the clock; an amount edit within
          // a running period keeps its renewal date and doesn't bill twice.
          ...(sameMonthly
            ? {}
            : { startedAt: now, nextChargeAt: plan === 'monthly' ? new Date(now.getTime() + PERIOD_MS) : null }),
          setBy: actorId,
        },
      });
      if (plan === 'monthly' && !sameMonthly) {
        await this.chargeMonthly(tx, merchantId, amt, now);
        return true;
      }
      return false;
    });
    if (charged) await this.wallet.afterStoreFee(merchantId);
  }

  // ── Read ──────────────────────────────────────────────────────────────────

  async overview(merchantId: bigint): Promise<BillingOverview> {
    const today = cairoDay();
    const monthStart = new Date(Date.now() - PERIOD_MS);
    const [sub, dayRow, pending, month, total, charges] = await Promise.all([
      this.db.storeSubscription.findUnique({ where: { merchantId } }),
      this.db.$queryRaw<{ counted: number }[]>`
        SELECT counted FROM store_fee_days WHERE merchant_id = ${merchantId} AND day = ${today}`,
      this.db.$queryRaw<{ n: bigint }[]>`
        SELECT COUNT(*) AS n FROM store_fee_queue q JOIN orders o ON o.id = q.order_id
         WHERE q.merchant_id = ${merchantId} AND q.processed_at IS NULL AND q.day = ${today}
           AND o.deleted_at IS NULL AND o.status NOT IN ('cancelled','duplicated')`,
      this.db.storeFeeCharge.aggregate({
        where: { merchantId, createdAt: { gte: monthStart } },
        _sum: { amount: true },
      }),
      this.db.storeFeeCharge.aggregate({ where: { merchantId }, _sum: { amount: true } }),
      this.db.storeFeeCharge.findMany({
        where: { merchantId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 100,
      }),
    ]);
    const todayOrders = Number(dayRow[0]?.counted ?? 0) + Number(pending[0]?.n ?? 0);
    return {
      plan: sub ? (sub.plan as Plan) : 'default',
      amount: (sub?.amount ?? new D(0)).toFixed(2),
      rate: (sub?.plan === 'per_order' ? sub.amount : DEFAULT_RATE).toFixed(2),
      nextChargeAt: sub?.nextChargeAt ?? null,
      startedAt: sub?.startedAt ?? null,
      freePerDay: FREE_PER_DAY,
      todayOrders,
      todayFree: Math.min(todayOrders, FREE_PER_DAY),
      monthFees: (month._sum.amount ?? new D(0)).toFixed(2),
      totalFees: (total._sum.amount ?? new D(0)).toFixed(2),
      charges: charges.map((c) => ({
        id: c.id.toString(),
        kind: c.kind,
        plan: c.plan === 'standard' ? 'default' : c.plan,
        amount: c.amount.toFixed(2),
        orders: c.orders,
        freeOrders: c.freeOrders,
        note: c.note,
        createdAt: c.createdAt,
      })),
    };
  }

  /** Current plan per merchant for the staff stores table (one IN query). */
  async plansFor(ids: bigint[]): Promise<Map<string, { plan: string; amount: string }>> {
    if (!ids.length) return new Map();
    const rows = await this.db.storeSubscription.findMany({ where: { merchantId: { in: ids } } });
    return new Map(rows.map((r) => [r.merchantId.toString(), { plan: r.plan, amount: r.amount.toFixed(2) }]));
  }
}

/** A MySQL DATE column comes back as a UTC-midnight Date; format without a tz shift. */
function cairoDayOfDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}
