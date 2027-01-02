/**
 * Order Purchases (145): demo data for presentations and screenshots.
 *
 *   npm run purchases:demo             clear the section, then fill it again
 *   npm run purchases:demo -- --clear  only clear it
 *
 * Runs through the section's own services, so totals, payments, stock and history
 * follow the same rules as the pages; only the dates are moved to the past after.
 * Clearing takes the units back out of stock, saves every purchase_* row to
 * `backups/`, then deletes suppliers, prices, offers, orders and payments.
 *
 * LOCAL ONLY: it refuses any database that is not on this machine.
 */
import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { ActivityService } from '../src/activity/activity.service';
import { AppModule } from '../src/app.module';
import { liveRates } from '../src/common/db/live-rates';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { PurchaseOrdersWriteService } from '../src/purchases/purchase-orders-write.service';
import { PurchasePaymentsService } from '../src/purchases/purchase-payments.service';
import { PurchaseProductsService } from '../src/purchases/purchase-products.service';
import { PurchaseReceivingService } from '../src/purchases/purchase-receiving.service';
import { PurchaseStockService } from '../src/purchases/purchase-stock.service';
import { PurchaseSuppliersService } from '../src/purchases/purchase-suppliers.service';
import type { PurchaseCaps } from '../src/purchases/purchases.access';
import { PurchasesCache } from '../src/purchases/purchases.cache';
import { orderOwed } from '../src/purchases/purchases.calc';

const ORDERS = 180;
const DAYS_BACK = 300;
const WORKERS = 6;
const DAY = 86_400_000;
const MIN = 60_000;
/** Products whose image file is not on this machine still show from the live site. */
const MEDIA = 'https://yallahsell.com';
/** Test, adult and medical products have no place on a slide. */
const SKIP =
  /vitcho|viga|titan|largo|xxxl|lindagumm|fertihulk|ginseng|gynecomastia|\btest\b|\d+ test|butt|nipple|slim|la vida|dumb?ling|_|^ool |collajoin|hanbera|surveillance|gps/i;

/** Invented names and unreachable contacts. */
const SUPPLIERS = [
  {
    name: 'Dune Line Trading',
    country: 'SA',
    city: 'Riyadh',
    currency: 'SAR',
    vat: 15,
    weight: 20,
  },
  {
    name: 'Blue Harbor Supplies',
    country: 'SA',
    city: 'Jeddah',
    currency: 'SAR',
    vat: 15,
    weight: 17,
  },
  {
    name: 'Palmstone Wholesale',
    country: 'SA',
    city: 'Dammam',
    currency: 'SAR',
    vat: 15,
    weight: 13,
  },
  {
    name: 'Silver Dhow Imports',
    country: 'AE',
    city: 'Dubai',
    currency: 'AED',
    vat: 5,
    weight: 11,
  },
  {
    name: 'Marsa Home Goods',
    country: 'SA',
    city: 'Jeddah',
    currency: 'SAR',
    vat: 15,
    weight: 9,
  },
  {
    name: 'Sandgate Electronics',
    country: 'AE',
    city: 'Sharjah',
    currency: 'USD',
    vat: 0,
    weight: 8,
  },
  {
    name: 'Rosewater Beauty Supply',
    country: 'SA',
    city: 'Riyadh',
    currency: 'SAR',
    vat: 15,
    weight: 7,
  },
  {
    name: 'Redwing Auto Accessories',
    country: 'JO',
    city: 'Amman',
    currency: 'SAR',
    vat: 0,
    weight: 5,
  },
  {
    name: 'Little Lantern Toys',
    country: 'KW',
    city: 'Kuwait City',
    currency: 'SAR',
    vat: 0,
    weight: 5,
  },
  {
    name: 'Pearl Coast Traders',
    country: 'BH',
    city: 'Manama',
    currency: 'SAR',
    vat: 0,
    weight: 5,
  },
] as const;
const NOTES = [
  'Pack each unit in its own box.',
  'Call the warehouse one day before arrival.',
  'Same specification as the last order.',
  'Arabic manual inside every box.',
  'Urgent, this product is running low.',
  'Check the plug type before shipping.',
];
const COMPLAINTS = [
  'Some boxes arrived with a different color than agreed.',
  'The packaging was weaker than the sample.',
  'Delivery came four days after the agreed date.',
];

// ── Same numbers on every run ────────────────────────────────────────────────
let seed = 20261230;
const rnd = (): number => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const between = (a: number, b: number): number => a + rnd() * (b - a);
const int = (a: number, b: number): number => Math.floor(between(a, b + 1));
const chance = (p: number): boolean => rnd() < p;
const one = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
function weighted<T>(list: readonly T[], w: (t: T, i: number) => number): T {
  let r = rnd() * list.reduce((a, t, i) => a + w(t, i), 0);
  for (const [i, t] of list.entries()) if ((r -= w(t, i)) < 0) return t;
  return list[list.length - 1];
}

type Target =
  'pending' | 'payment_approval' | 'processing' | 'finished' | 'cancelled';
function targetFor(age: number): Target {
  const table: Array<[number, Partial<Record<Target, number>>]> = [
    [3, { pending: 55, payment_approval: 35, processing: 10 }],
    [10, { pending: 15, payment_approval: 35, processing: 45, cancelled: 5 }],
    [30, { payment_approval: 8, processing: 55, finished: 30, cancelled: 7 }],
    [60, { processing: 15, finished: 77, cancelled: 8 }],
    [Infinity, { processing: 1, finished: 92, cancelled: 7 }],
  ];
  const odds = Object.entries(table.find(([max]) => age < max)![1]);
  return weighted(odds, ([, w]) => w)[0] as Target;
}

async function main(): Promise<void> {
  const host = new URL(process.env.DATABASE_URL ?? 'mysql://none/none')
    .hostname;
  if (
    !['localhost', '127.0.0.1'].includes(host) ||
    process.env.NODE_ENV === 'production'
  )
    throw new Error(
      `Refusing to run on "${host}": demo data is for a local database only.`,
    );

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  const get = <T>(c: new (...args: never[]) => T): T =>
    app.get<T>(c, { strict: false });
  const db = get(CatalogPrismaService);
  const cache = get(PurchasesCache);
  const write = get(PurchaseOrdersWriteService);
  const payments = get(PurchasePaymentsService);
  const receiving = get(PurchaseReceivingService);
  const stock = get(PurchaseStockService);
  const suppliers = get(PurchaseSuppliersService);
  const products = get(PurchaseProductsService);
  // A thousand demo lines don't belong in the activity log. Stock changes are
  // written another way and stay: Stock Management builds its balance from them.
  get(ActivityService).record = (): void => undefined;

  const caps: PurchaseCaps = {
    contact: true,
    costs: true,
    payments: true,
    pii: true,
  };
  const staff = await db.users.findMany({
    where: { username: { in: ['admin', 'samyjoe01011000'] } },
    select: { id: true },
  });
  const boss = staff[0]?.id ?? 1n;
  const actor = (): bigint => (staff.length ? one(staff).id : boss);

  // ── Clear ──────────────────────────────────────────────────────────────────
  const inStock = await db.purchaseOrderItem.findMany({
    where: { addedQty: { gt: 0 } },
    select: { orderId: true },
    distinct: ['orderId'],
  });
  const dump = {
    suppliers: await db.purchaseSupplier.findMany({
      include: { countries: true },
    }),
    prices: await db.purchasePrice.findMany(),
    offers: await db.purchaseOffer.findMany(),
    orders: await db.purchaseOrder.findMany(),
    items: await db.purchaseOrderItem.findMany(),
    payments: await db.purchasePayment.findMany({ include: { files: true } }),
    deliveries: await db.purchaseDelivery.findMany({
      include: { lines: true },
    }),
    moves: await db.purchaseStockMove.findMany(),
    log: await db.purchaseOrderLog.findMany(),
  };
  mkdirSync('backups', { recursive: true });
  const file = join(
    'backups',
    `purchases-${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
  );
  writeFileSync(
    file,
    JSON.stringify(
      dump,
      (_k, v: unknown) => (typeof v === 'bigint' ? v.toString() : v),
      1,
    ),
  );
  console.log(
    `saved ${dump.orders.length} orders, ${dump.suppliers.length} suppliers to ${file}`,
  );
  for (const { orderId } of inStock)
    await write.remove(orderId, boss, 'update');
  await db.$transaction([
    db.purchaseStockMove.deleteMany(),
    db.purchaseOrder.deleteMany(), // items, payments, deliveries and history go with it
    db.purchaseOffer.deleteMany(),
    db.purchasePrice.deleteMany(),
    db.purchaseSupplier.deleteMany(),
  ]);
  await cache.bumpStock();
  console.log(
    `cleared, units of ${inStock.length} orders taken back out of stock`,
  );
  if (process.argv.includes('--clear')) return void (await app.close());

  // ── Products ───────────────────────────────────────────────────────────────
  const now = Date.now();
  const SA = await db.country.findFirstOrThrow({ where: { code: 'SA' } });
  const countryId = new Map(
    (await db.country.findMany({ where: { deletedAt: null } })).map((c) => [
      c.code,
      c.id,
    ]),
  );
  const rates = await liveRates(db);
  const pool = (
    await db.productSku.findMany({
      where: {
        saleType: 'dropshipping',
        deletedAt: null,
        ownerKey: 0,
        countryId: SA.id,
        onRequest: false,
        // Above the alert bands, so clearing never sends a low stock alert.
        stock: { gt: 30 },
        traderPrice: { gte: 5 },
        products: {
          status: 'accepted_admin',
          deletedAt: null,
          thumbnail: { not: null },
        },
      },
      select: {
        id: true,
        productId: true,
        traderPrice: true,
        products: { select: { titleEn: true, thumbnail: true } },
      },
      orderBy: [{ stock: 'desc' }, { id: 'asc' }],
    })
  )
    .filter((s) => !SKIP.test(s.products.titleEn))
    .map((s) => ({
      sku: String(s.id),
      productId: s.productId,
      price: Number(s.traderPrice),
      /** Share of the selling price we buy it for. */
      cost: chance(0.12) ? between(0.76, 0.88) : between(0.42, 0.66),
    }));
  if (pool.length < 20)
    throw new Error(`Only ${pool.length} dropshipping products fit.`);
  console.log(`${pool.length} dropshipping products`);

  // ── Suppliers and prices ───────────────────────────────────────────────────
  type Product = (typeof pool)[number];
  type Supplier = (typeof SUPPLIERS)[number] & {
    id: number;
    sells: Product[];
    dear: number;
  };
  const team: Supplier[] = [];
  for (const [i, s] of SUPPLIERS.entries()) {
    const id = await suppliers.save(
      {
        name: s.name,
        phone: `+000 555 01${String(i).padStart(2, '0')}`,
        email: `sales@${s.name.toLowerCase().replace(/[^a-z]+/g, '-')}.example`,
        currencyCode: s.currency,
        countryIds: [countryId.get(s.country)!],
        bank: {
          bankName: 'Demo Bank',
          accountName: s.name,
          accountNumber: `0000 0000 ${String(i + 1).padStart(4, '0')}`,
        },
      },
      boss,
      caps,
    );
    await db.purchaseSupplier.update({
      where: { id },
      data: { createdAt: new Date(now - (DAYS_BACK + 20 - i) * DAY) },
    });
    // The big ones carry more; every product has at least one of them.
    const sells = pool.filter(
      (_, n) => n % 3 === i || rnd() < 0.12 + s.weight / 90,
    );
    team.push({ ...s, id, sells, dear: between(0.95, 1.07) });
  }
  const buyingOf = (p: Product, s: Supplier): number =>
    Math.max(
      0.5,
      (p.price * p.cost * s.dear * Number(rates.get(s.currency)!)) /
        Number(rates.get('SAR')!),
    );
  for (const p of pool) {
    const from = team.filter((s) => s.sells.includes(p)).slice(0, 3);
    await products.savePricing(
      {
        productId: p.productId,
        prices: [
          {
            supplierId: null,
            minQty: 1,
            buying: null,
            buyingCurrency: 'SAR',
            selling: p.price.toFixed(2),
            sellingCurrency: 'SAR',
          },
          ...from.map((s) => ({
            supplierId: s.id,
            minQty: 1,
            buying: buyingOf(p, s).toFixed(2),
            buyingCurrency: s.currency,
            selling: null,
            sellingCurrency: 'SAR',
          })),
        ],
        removedPrices: [],
        offers: chance(0.6)
          ? [100, 300, 500].map((minQty, n) => ({
              minQty,
              selling: (p.price * (0.97 - n * 0.03)).toFixed(2),
              sellingCurrency: 'SAR',
            }))
          : [],
        removedOffers: [],
      },
      boss,
      caps,
    );
  }

  // ── Orders, planned oldest first so the numbers follow the dates ────────────
  /** Working hours in Cairo, never before the step it follows, never in the future. */
  const office = (t: number, after: number): number => {
    const d = new Date(t);
    d.setUTCHours(int(7, 15), int(0, 59), int(0, 59), 0);
    return Math.min(
      Math.max(d.getTime(), after + int(7, 50) * MIN),
      now - 2 * MIN,
    );
  };
  const plans = Array.from({ length: ORDERS }, () => {
    const age = Math.max(0.15, DAYS_BACK * rnd() ** 2);
    return { created: office(now - age * DAY, 0), age };
  })
    .sort((a, b) => a.created - b.created)
    .map(({ created, age }, n) => {
      const supplier = weighted(team, (s) => s.weight);
      const lines = new Set<Product>();
      const want = Math.min(
        weighted([1, 2, 3, 4, 5], (_, i) => [30, 30, 20, 12, 8][i]),
        supplier.sells.length,
      );
      while (lines.size < want)
        lines.add(weighted(supplier.sells, (_, i) => 1 / (i + 4)));
      return {
        n,
        created,
        age,
        supplier,
        lines: [...lines],
        target: targetFor(age),
        by: actor(),
      };
    });

  const ids: bigint[] = [];
  for (const p of plans) {
    const { supplier: s } = p;
    const id = await write.create(
      {
        idemKey: `demo-${now}-${p.n}`,
        supplierId: s.id,
        currencyCode: s.currency,
        fromCountryId: countryId.get(s.country),
        fromCity: s.city,
        toCountryId: SA.id,
        transport:
          s.country === 'SA' ? 'land' : one(['air', 'sea', 'land'] as const),
        deadline: new Date(p.created + int(16, 38) * DAY)
          .toISOString()
          .slice(0, 10),
        note: chance(0.3) ? one(NOTES) : null,
        codes: chance(0.5)
          ? Array.from({ length: int(1, 2) }, () => String(int(10000, 99999)))
          : null,
        items: p.lines.map((l) => ({
          skuId: l.sku,
          qty: int(2, 24) * 10,
          buying: (buyingOf(l, s) * between(0.96, 1.05)).toFixed(2),
          buyingCurrency: s.currency,
          selling: l.price.toFixed(2),
          sellingCurrency: 'SAR',
          taxPercent: String(s.vat),
        })),
      },
      p.by,
    );
    ids.push(id);
    // The goods can't arrive before the order was made, so its date moves first.
    await db.purchaseOrder.update({
      where: { id },
      data: { createdAt: new Date(p.created) },
    });
  }
  console.log(`${ids.length} orders created`);

  /** Stock goes in one order at a time, so each SKU's history adds up line by line. */
  let queue: Promise<unknown> = Promise.resolve();
  const finish = (id: bigint, by: bigint): Promise<unknown> =>
    (queue = queue.then(async () => {
      const { rows } = await stock.preview([id], caps);
      await stock.confirm(
        rows.map((r) => ({ itemId: r.itemId, pendingSeen: r.pending })),
        by,
      );
    }));

  // Decided here, before the workers run, so a run never depends on their speed.
  const steps = plans.map((p, i) => {
    const id = ids[i];
    const out: Array<{
      day: number;
      run: (at: Date, n: number) => Promise<unknown>;
    }> = [];
    const step = (
      day: number,
      run: (at: Date, n: number) => Promise<unknown>,
    ): void => {
      out.push({ day, run });
    };
    const pay = (day: number, share: number): void => {
      const reference = `TRX-${int(100000, 999999)}`;
      const by = p.by;
      step(day, async (paidAt, n) => {
        const o = await db.purchaseOrder.findUniqueOrThrow({ where: { id } });
        const left = orderOwed(o).sub(o.paidTotal);
        // A deposit is a round number, the last payment is whatever is left.
        const amount =
          share >= 1 ? left : left.mul(share).div(50).floor().mul(50);
        if (amount.gt(0))
          await payments.add(
            {
              orderId: String(id),
              amount: amount.toFixed(2),
              paidAt,
              reference,
              idemKey: `demo-${now}-${id}-p${n}`,
            },
            by,
          );
      });
    };
    const receive = (day: number, share: number): void =>
      step(day, async (receivedAt, n) => {
        const items = await db.purchaseOrderItem.findMany({
          where: { orderId: id },
        });
        await receiving.receive(
          {
            orderId: String(id),
            receivedAt,
            idemKey: `demo-${now}-${id}-r${n}`,
            lines: items
              .map((l) => ({
                itemId: String(l.id),
                qty:
                  share >= 1
                    ? l.qty - l.receivedQty
                    : Math.ceil((l.qty - l.receivedQty) * share),
              }))
              .filter((l) => l.qty > 0),
          },
          p.by,
        );
      });

    const share = between(0.02, 0.05);
    step(0.05, async () => {
      const o = await db.purchaseOrder.findUniqueOrThrow({ where: { id } });
      const fees = Math.max(
        20,
        Math.round((Number(o.buyingTotal) * share) / 5) * 5,
      );
      await write.setTotals(
        { orderId: String(id), deliveryFees: String(fees) },
        p.by,
        caps,
      );
    });
    const { target } = p;
    if (target === 'pending') return out;
    if (target === 'cancelled') {
      if (chance(0.5))
        step(0.8, () => write.setStatus(id, 'payment_approval', p.by));
      step(between(1.5, 4), () => write.setStatus(id, 'cancelled', boss));
      return out;
    }
    let t = between(0.2, 1.2);
    step(t, () => write.setStatus(id, 'payment_approval', boss));
    const mode =
      target === 'payment_approval'
        ? weighted(
            ['unset', 'credit', 'deposit', 'full'],
            (_, i2) => [45, 20, 25, 10][i2],
          )
        : target === 'processing'
          ? weighted(['credit', 'deposit', 'full'], (_, i2) => [20, 45, 35][i2])
          : weighted(
              ['credit', 'deposit', 'settled', 'full'],
              (_, i2) => [6, 16, 38, 40][i2],
            );
    if (mode === 'unset') return out;
    t += between(0.2, 1.3);
    if (mode === 'credit') step(t, () => payments.setCredit(id, p.by));
    else pay(t, mode === 'full' ? 1 : between(0.3, 0.6));
    if (target === 'payment_approval') return out;

    t += between(0.1, 0.8);
    step(t, () => write.setStatus(id, 'processing', boss));
    const arrival =
      target === 'processing'
        ? weighted(['none', 'part', 'all'], (_, i2) => [40, 40, 20][i2])
        : 'all';
    t += between(5, 14);
    const first = t;
    if (arrival !== 'none') {
      const inParts = arrival === 'part' || chance(0.35);
      if (inParts) receive(t, between(0.35, 0.7));
      if (
        arrival === 'all' &&
        !(target === 'finished' && inParts && chance(0.25))
      ) {
        if (inParts) t += between(2, 6);
        receive(t, 1);
      }
    }
    if (mode === 'settled') pay(first + between(0.5, 12), 1);
    if (target === 'finished') {
      t += between(0.2, 1.5);
      step(t, () => finish(id, p.by));
      if (chance(0.06)) {
        const complaint = one(COMPLAINTS);
        step(t + between(1, 3), () => write.setComplaint(id, complaint, p.by));
      }
    }
    return out.sort((a, b) => a.day - b.day);
  });

  let next = 0;
  let done = 0;
  const work = async (): Promise<void> => {
    while (next < plans.length) {
      const i = next++;
      const [id, p] = [ids[i], plans[i]];
      let at = p.created;
      let lastLog = 0n;
      // Everything a step just wrote with today's date gets the step's own date.
      const date = async (): Promise<void> => {
        const createdAt = new Date(at);
        const rows = await db.purchaseOrderLog.findMany({
          where: { orderId: id, id: { gt: lastLog } },
          select: { id: true },
        });
        if (rows.length) {
          await db.purchaseOrderLog.updateMany({
            where: { id: { in: rows.map((r) => r.id) } },
            data: { createdAt },
          });
          lastLog = rows.reduce((a, r) => (r.id > a ? r.id : a), lastLog);
        }
      };
      await date();
      const longest = Math.max(...steps[i].map((s) => s.day));
      const fit = Math.min(1, ((now - p.created) / DAY / longest) * 0.95);
      let statusAt = at;
      let finishedAt: number | null = null;
      let creditAt: number | null = null;
      for (const [n, s] of steps[i].entries()) {
        at = office(p.created + s.day * fit * DAY, at);
        const before = await db.purchaseOrder.findUniqueOrThrow({
          where: { id },
        });
        await s.run(new Date(at), n);
        await date();
        const after = await db.purchaseOrder.findUniqueOrThrow({
          where: { id },
        });
        if (after.status !== before.status) statusAt = at;
        if (after.status === 'finished' && before.status !== 'finished')
          finishedAt = at;
        if (creditAt === null && after.paymentState === 'credit') creditAt = at;
      }
      const created = new Date(p.created);
      if (creditAt !== null)
        await db.purchasePayment.updateMany({
          where: { orderId: id, kind: 'credit' },
          data: { paidAt: new Date(creditAt), createdAt: new Date(creditAt) },
        });
      await db.$executeRaw`UPDATE purchase_payments SET created_at = paid_at WHERE order_id = ${id}`;
      await db.$executeRaw`UPDATE purchase_deliveries SET created_at = received_at WHERE order_id = ${id}`;
      await db.purchaseOrderItem.updateMany({
        where: { orderId: id },
        data: { createdAt: created, updatedAt: new Date(at) },
      });
      await db.$executeRaw`
        UPDATE purchase_order_items SET product_image = CONCAT(${MEDIA}, product_image), updated_at = updated_at
         WHERE order_id = ${id} AND product_image LIKE '/uploads/%'`;
      if (finishedAt !== null)
        await db.purchaseStockMove.updateMany({
          where: { orderId: id },
          data: { createdAt: new Date(finishedAt) },
        });
      await db.purchaseOrder.update({
        where: { id },
        data: {
          statusAt: new Date(statusAt),
          ...(finishedAt !== null ? { finishedAt: new Date(finishedAt) } : {}),
          updatedAt: new Date(at),
        },
      });
      if (++done % 20 === 0)
        console.log(`${done} / ${plans.length} orders done`);
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, work));
  await cache.bumpStock();
  console.table(
    await db.purchaseOrder
      .groupBy({
        by: ['status', 'paymentState'],
        _count: { _all: true },
        orderBy: [{ status: 'asc' }, { paymentState: 'asc' }],
      })
      .then((g) =>
        g.map((r) => ({
          status: r.status,
          payment: r.paymentState,
          orders: r._count._all,
        })),
      ),
  );
  await app.close();
}

main()
  .then(() => process.exit(0))
  .catch((e: unknown) => {
    console.error(e);
    process.exit(1);
  });
