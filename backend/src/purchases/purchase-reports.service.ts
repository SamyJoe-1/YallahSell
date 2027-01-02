import { Injectable } from '@nestjs/common';
import { liveRates } from '../common/db/live-rates';
import { AppException } from '../common/errors/app.exception';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma, type PurchaseOrderStatus } from '../prisma/catalog/generated';
import {
  MONEY_COLUMNS,
  OWED_SQL,
  COUNTED_ORDER_SQL,
  type MoneyRow,
} from './purchase-suppliers.service';
import { PurchaseContacts } from './purchase-contacts';
import { maskCost, type PurchaseCaps } from './purchases.access';
import { MIXED_CURRENCY, orderRef, searchOrdersSql } from './purchases.calc';
import { PURCHASE_TTL, PurchasesCache } from './purchases.cache';
import {
  cairoDay,
  cairoMonths,
  purchaseWindow,
  windowDays,
} from './purchases.time';
import { SortDir } from '../admin/admin.args';
import { paginate } from '../admin/admin.util';
import type {
  PurchaseHealthArgs,
  PurchaseMoneyArgs,
  PurchaseWalletArgs,
} from './purchases.inputs';
import {
  ordersWhere,
  today as cairoToday,
  walletOrders,
} from './purchase-orders.where';
import type {
  PurchaseAnalyticsModel,
  PurchaseProductBreakdownModel,
  PurchaseProductHealthPageModel,
  PurchaseWalletModel,
} from './purchases.models';

const D = Prisma.Decimal;
type Dec = Prisma.Decimal;
const TOP = 10;
const TOP_PRODUCTS = 25;
const MONTHS = 24;
/** The most orders one product's pop-up lists, newest first. */
const MAX_BREAKDOWN = 500;

interface ProductRow {
  id: number;
  name: string;
  image: string | null;
  n: bigint;
  units: Dec;
  currency: string;
  converted: bigint;
  buying: Dec;
  selling: Dec;
  margin: Dec;
  pct: Dec;
}

/** How this answer turns an order's money into one currency. */
interface Money {
  currency: string;
  converted: boolean;
  /** Order-currency amount -> answer currency, on alias `o`. */
  sql: (amount: Prisma.Sql) => Prisma.Sql;
}

/** Both wallets and the analytics page: the same conversion. */
@Injectable()
export class PurchaseReportsService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: PurchasesCache,
    private readonly contacts: PurchaseContacts,
  ) {}

  /** The date the window and the months read. */
  private static dateColumn(args: PurchaseMoneyArgs): Prisma.Sql {
    if (args.dateField === 'finished') return Prisma.sql`o.finished_at`;
    if (args.dateField === 'updated') return Prisma.sql`o.updated_at`;
    if (args.dateField === 'deadline') return Prisma.sql`o.deadline`;
    return Prisma.sql`o.created_at`;
  }

  /** The orders the filters pick. Every number of the page is about these only. */
  private static scope(args: PurchaseMoneyArgs): Prisma.Sql {
    const w = purchaseWindow(args);
    const parts = [Prisma.sql`1 = 1`];
    if (args.dateField === 'deadline') {
      const d = windowDays(w);
      if (d.gte) parts.push(Prisma.sql`o.deadline >= ${d.gte}`);
      if (d.lte) parts.push(Prisma.sql`o.deadline <= ${d.lte}`);
    } else {
      const column = PurchaseReportsService.dateColumn(args);
      if (w.gte) parts.push(Prisma.sql`${column} >= ${w.gte}`);
      if (w.lt) parts.push(Prisma.sql`${column} < ${w.lt}`);
    }
    if (args.supplierId)
      parts.push(Prisma.sql`o.supplier_id = ${args.supplierId}`);
    if (args.supplierIds?.length)
      parts.push(
        Prisma.sql`o.supplier_id IN (${Prisma.join(args.supplierIds)})`,
      );
    if (args.countryId)
      parts.push(Prisma.sql`o.from_country_id = ${args.countryId}`);
    if (args.toCountryId)
      parts.push(Prisma.sql`o.to_country_id = ${args.toCountryId}`);
    if (args.statuses?.length)
      parts.push(Prisma.sql`o.status IN (${Prisma.join(args.statuses)})`);
    const q = args.search?.trim();
    if (q) parts.push(searchOrdersSql(q));
    if (args.productId) {
      parts.push(
        Prisma.sql`EXISTS (SELECT 1 FROM purchase_order_items x WHERE x.order_id = o.id AND x.product_id = ${args.productId})`,
      );
    }
    return Prisma.join(parts, ' AND ');
  }

  /**
   * One row per product line, its numbers adding up to the order's own totals
   * (typed ones included) the way `lineMargins` shares them.
   */
  private static lines(scope: Prisma.Sql): Prisma.Sql {
    return Prisma.sql`
      l AS (
        SELECT i.order_id, i.product_id, i.product_name, i.product_image, i.qty,
               i.received_qty, i.added_qty,
               ROUND(i.buying * i.qty * i.buying_rate, 2) AS b,
               ROUND(ROUND(i.buying * i.qty * i.buying_rate, 2) * i.tax_percent / 100, 2) AS t,
               ROUND(i.selling * i.qty * i.selling_rate, 2) AS s
          FROM purchase_orders o JOIN purchase_order_items i ON i.order_id = o.id
         WHERE ${COUNTED_ORDER_SQL} AND ${scope}),
      w AS (
        SELECT l.*, SUM(b) OVER k AS sb, SUM(t) OVER k AS st, SUM(s) OVER k AS ss
          FROM l WINDOW k AS (PARTITION BY order_id)),
      s AS (
        SELECT w.*,
               COALESCE(o.buying_total * w.b / NULLIF(w.sb, 0), 0) AS buying,
               COALESCE(o.selling_total * w.s / NULLIF(w.ss, 0), 0) AS selling,
               COALESCE(o.selling_total * w.s / NULLIF(w.ss, 0), 0)
                 - COALESCE(o.buying_total * w.b / NULLIF(w.sb, 0), 0)
                 - COALESCE(IF(w.st > 0, o.tax_total * w.t / w.st, o.tax_total * w.b / NULLIF(w.sb, 0)), 0)
                 - COALESCE(o.delivery_fees * w.qty / NULLIF(o.ordered_qty, 0), 0) AS margin
          FROM w JOIN purchase_orders o ON o.id = w.order_id)`;
  }

  private static oneProduct(args: PurchaseMoneyArgs): Prisma.Sql {
    return args.productId
      ? Prisma.sql`WHERE s.product_id = ${args.productId}`
      : Prisma.empty;
  }

  /**
   * One row per product (`v`), the way e-global counts it: in the product's own
   * currency when all its orders share one (or it is the picked one), else in
   * the picked currency, or USD.
   */
  private async byProduct(args: PurchaseMoneyArgs): Promise<Prisma.Sql> {
    const target = args.currency ?? MIXED_CURRENCY;
    const rate = (await liveRates(this.db, [target])).get(target);
    if (!rate)
      throw AppException.validation(`There is no exchange rate for ${target}.`);
    const own = args.currency
      ? Prisma.sql`(g.codes = 1 AND g.code = ${args.currency})`
      : Prisma.sql`(g.codes = 1)`;
    const show = (sum: Prisma.Sql, usd: Prisma.Sql): Prisma.Sql =>
      Prisma.sql`IF(${own}, ${sum}, ${usd} * ${rate})`;
    return Prisma.sql`
      ${PurchaseReportsService.lines(PurchaseReportsService.scope(args))},
      g AS (
        SELECT s.product_id AS id, MAX(s.product_name) AS name, MAX(s.product_image) AS image,
               COUNT(DISTINCT s.order_id) AS n, SUM(s.qty) AS units,
               COUNT(DISTINCT o.currency_code) AS codes, MIN(o.currency_code) AS code,
               SUM(s.buying) AS b, SUM(s.selling) AS se, SUM(s.margin) AS mg,
               SUM(s.buying / o.exchange_rate) AS b_usd,
               SUM(s.selling / o.exchange_rate) AS se_usd,
               SUM(s.margin / o.exchange_rate) AS mg_usd
          FROM s JOIN purchase_orders o ON o.id = s.order_id
          ${PurchaseReportsService.oneProduct(args)}
         GROUP BY s.product_id),
      v AS (
        SELECT g.id, g.name, g.image, g.n, g.units,
               IF(${own}, g.code, ${target}) AS currency, NOT ${own} AS converted,
               ${show(Prisma.sql`g.b`, Prisma.sql`g.b_usd`)} AS buying,
               ${show(Prisma.sql`g.se`, Prisma.sql`g.se_usd`)} AS selling,
               ${show(Prisma.sql`g.mg`, Prisma.sql`g.mg_usd`)} AS margin,
               ROUND(COALESCE(${show(Prisma.sql`g.mg`, Prisma.sql`g.mg_usd`)}
                 / NULLIF(${show(Prisma.sql`g.se`, Prisma.sql`g.se_usd`)}, 0), 0) * 100, 2) AS pct
          FROM g)`;
  }

  private static key(args: PurchaseMoneyArgs): Record<string, unknown> {
    return {
      w: purchaseWindow(args),
      s: args.supplierId,
      ss: args.supplierIds,
      c: args.currency,
      k: args.countryId,
      to: args.toCountryId,
      st: args.statuses,
      q: args.search?.trim(),
      p: args.productId,
      f: args.dateField,
    };
  }

  /** One shared currency is shown exactly; several go through each order's frozen rate. */
  private async money(
    args: PurchaseMoneyArgs,
    rows: readonly MoneyRow[],
  ): Promise<Money> {
    const only = rows.length === 1 ? rows[0].currency : null;
    const currency = args.currency ?? only ?? MIXED_CURRENCY;
    if (rows.length === 0 || only === currency) {
      return { currency, converted: false, sql: (a) => a };
    }
    const rate = (await liveRates(this.db, [currency])).get(currency);
    if (!rate)
      throw AppException.validation(
        `There is no exchange rate for ${currency}.`,
      );
    return {
      currency,
      converted: true,
      sql: (a) => Prisma.sql`((${a}) / o.exchange_rate * ${rate})`,
    };
  }

  private byCurrency(scope: Prisma.Sql): Promise<MoneyRow[]> {
    return this.db.$queryRaw<MoneyRow[]>`
      SELECT ${MONEY_COLUMNS} FROM purchase_orders o
       WHERE ${COUNTED_ORDER_SQL} AND ${scope} GROUP BY o.currency_code`;
  }

  /** The three balances, over exactly the orders the wallet's list shows. */
  wallet(
    args: PurchaseWalletArgs,
    caps: PurchaseCaps,
  ): Promise<PurchaseWalletModel> {
    const orders = walletOrders(args);
    const key = {
      args: {
        ...orders,
        page: undefined,
        perPage: undefined,
        sort: undefined,
        dir: undefined,
      },
      w: purchaseWindow(args),
      day: args.deadline ? cairoToday() : null,
    };
    return this.cache.read(
      'wallet',
      caps,
      key,
      PURCHASE_TTL.money,
      async () => {
        const groups = await this.db.purchaseOrder.groupBy({
          by: ['currencyCode', 'exchangeRate'],
          where: ordersWhere(orders, this.db.purchaseOrder.fields),
          _count: { _all: true },
          _sum: {
            buyingTotal: true,
            taxTotal: true,
            deliveryFees: true,
            paidTotal: true,
          },
        });
        const codes = [...new Set(groups.map((g) => g.currencyCode))];
        const only = codes.length === 1 ? codes[0] : null;
        const currency = args.showIn ?? only ?? MIXED_CURRENCY;
        // One shared currency is shown exactly; the rest through each order's frozen rate.
        const converted = groups.length > 0 && only !== currency;
        const rate = converted
          ? (await liveRates(this.db, [currency])).get(currency)
          : new D(1);
        if (!rate)
          throw AppException.validation(
            `There is no exchange rate for ${currency}.`,
          );
        let owed = new D(0);
        let settled = new D(0);
        let ordersCount = 0;
        for (const g of groups) {
          const show = (v: Dec): Dec =>
            converted ? v.mul(rate).div(g.exchangeRate) : v;
          const sum = g._sum;
          owed = owed.add(
            show(
              new D(sum.buyingTotal ?? 0)
                .add(sum.taxTotal ?? 0)
                .add(sum.deliveryFees ?? 0),
            ),
          );
          settled = settled.add(show(new D(sum.paidTotal ?? 0)));
          ordersCount += g._count._all;
        }
        const total = owed.toDecimalPlaces(2);
        const paid = settled.toDecimalPlaces(2);
        return {
          currencyCode: currency,
          converted,
          total: maskCost(total.toFixed(2), caps),
          credit: maskCost(total.sub(paid).toFixed(2), caps),
          paid: maskCost(paid.toFixed(2), caps),
          ordersCount,
        };
      },
    );
  }

  analytics(
    args: PurchaseMoneyArgs,
    caps: PurchaseCaps,
  ): Promise<PurchaseAnalyticsModel> {
    const today = cairoDay();
    return this.cache.read(
      'analytics',
      caps,
      { ...PurchaseReportsService.key(args), today },
      PURCHASE_TTL.money,
      () => this.loadAnalytics(args, caps, today),
    );
  }

  private async loadAnalytics(
    args: PurchaseMoneyArgs,
    caps: PurchaseCaps,
    today: string,
  ): Promise<PurchaseAnalyticsModel> {
    const scope = PurchaseReportsService.scope(args);
    const m = await this.money(args, await this.byCurrency(scope));
    const owed = m.sql(OWED_SQL);
    const paid = m.sql(Prisma.sql`o.paid_total`);
    const oneProduct = PurchaseReportsService.oneProduct(args);
    const lines = PurchaseReportsService.lines(scope);
    // Filtered by one product, buying, margin and units are that product's
    // alone. Paid and credit belong to an order as a whole, so they stay whole.
    const orders = Prisma.sql`
      WITH ${lines},
      p AS (SELECT s.order_id, SUM(s.buying) AS buying, SUM(s.selling) AS selling, SUM(s.margin) AS margin,
                   SUM(s.qty) AS ordered, SUM(s.received_qty) AS received, SUM(s.added_qty) AS stocked
              FROM s ${oneProduct} GROUP BY s.order_id),
      x AS (SELECT o.*, p.stocked,
                   ${args.productId ? Prisma.sql`p.buying` : Prisma.sql`o.buying_total`} AS x_buying,
                   ${args.productId ? Prisma.sql`p.selling` : Prisma.sql`o.selling_total`} AS x_selling,
                   ${args.productId ? Prisma.sql`p.margin` : Prisma.sql`o.selling_total - o.buying_total - o.tax_total - o.delivery_fees`} AS x_margin,
                   p.ordered, p.received
              FROM p JOIN purchase_orders o ON o.id = p.order_id)`;
    // Buying is the goods alone. VAT and delivery are in what we owe and the margin.
    const buying = m.sql(Prisma.sql`o.x_buying`);
    const lineBuy = m.sql(Prisma.sql`s.buying`);
    const unitBuy = m.sql(Prisma.sql`s.buying / s.qty`);
    const now = new Date();
    const { lt } = purchaseWindow(args);
    let end = lt && lt < now ? new Date(lt.getTime() - 1) : now;
    // A deadline can be ahead of today, so its months end at the last one.
    if (args.dateField === 'deadline') {
      const [last] = await this.db.$queryRaw<{ day: Date | null }[]>`
        SELECT MAX(o.deadline) AS day FROM purchase_orders o
         WHERE ${COUNTED_ORDER_SQL} AND ${scope}`;
      end = last.day ?? end;
    }
    const months = cairoMonths(end, MONTHS);
    const starts = Prisma.join(
      months.map((x) => Prisma.sql`${x.start.getTime() / 1000}`),
    );

    const byProduct = await this.byProduct(args);
    const [totals, status, byMonth, suppliers, products, costs] =
      await Promise.all([
        this.db.$queryRaw<
          {
            n: bigint;
            buying: Dec | null;
            owed: Dec | null;
            paid: Dec | null;
            margin: Dec | null;
            selling: Dec | null;
            receiving: Dec | null;
            ordered: Dec | null;
            received: Dec | null;
            stocked: Dec | null;
            days: Dec | null;
            overdue: Dec | null;
          }[]
        >`
        ${orders}
        SELECT COUNT(*) AS n, SUM(${buying}) AS buying, SUM(${owed}) AS owed, SUM(${paid}) AS paid,
               SUM(${m.sql(Prisma.sql`o.x_margin`)}) AS margin,
               SUM(${m.sql(Prisma.sql`o.x_selling`)}) AS selling,
               SUM(IF(o.status = 'processing', o.ordered - o.received, 0)) AS receiving,
               SUM(o.ordered) AS ordered, SUM(o.received) AS received, SUM(o.stocked) AS stocked,
               AVG(CASE WHEN o.ordered_qty > 0 AND o.received_qty >= o.ordered_qty
                        THEN GREATEST(TIMESTAMPDIFF(HOUR, o.created_at, o.received_at), 0) / 24 END) AS days,
               SUM(o.deadline < ${today} AND o.status <> 'finished') AS overdue
          FROM x o`,
        // Counts, not money: the orders list's own rows, pending and cancelled too.
        this.db.$queryRaw<
          {
            status: PurchaseOrderStatus;
            n: bigint;
            nothing: Dec;
            everything: Dec;
          }[]
        >`
        SELECT o.status, COUNT(*) AS n, SUM(o.received_qty <= 0) AS nothing,
               SUM(o.received_qty > 0 AND o.received_qty >= o.ordered_qty) AS everything
          FROM purchase_orders o
         WHERE o.deleted_at IS NULL AND ${scope} GROUP BY o.status`,
        // Months begin at midnight in Cairo.
        this.db.$queryRaw<{ m: bigint; n: bigint; buying: Dec; paid: Dec }[]>`
        ${orders}
        SELECT INTERVAL(UNIX_TIMESTAMP(${PurchaseReportsService.dateColumn(args)}), ${starts}) AS m, COUNT(*) AS n,
               SUM(${buying}) AS buying, SUM(${paid}) AS paid
          FROM x o GROUP BY m HAVING m > 0 ORDER BY m`,
        this.db.$queryRaw<
          {
            id: number;
            name: string;
            n: bigint;
            products: bigint;
            owed: Dec;
            paid: Dec;
            margin: Dec;
            selling: Dec;
          }[]
        >`
        ${orders},
        y AS (SELECT o.supplier_id, COUNT(DISTINCT s.product_id) AS products
                FROM s JOIN purchase_orders o ON o.id = s.order_id ${oneProduct}
               GROUP BY o.supplier_id)
        SELECT z.id, z.name, COUNT(*) AS n, MAX(y.products) AS products,
               SUM(${owed}) AS owed, SUM(${paid}) AS paid,
               SUM(${m.sql(Prisma.sql`o.x_margin`)}) AS margin,
               SUM(${m.sql(Prisma.sql`o.x_selling`)}) AS selling
          FROM x o JOIN purchase_suppliers z ON z.id = o.supplier_id
          JOIN y ON y.supplier_id = o.supplier_id
         GROUP BY z.id, z.name
         -- A ranking by a hidden number would tell it.
         ORDER BY ${caps.costs ? Prisma.sql`owed` : Prisma.sql`n`} DESC, z.id LIMIT ${TOP}`,
        this.db.$queryRaw<ProductRow[]>`
        WITH ${byProduct}
        SELECT * FROM v ORDER BY v.n DESC, v.units DESC, v.id LIMIT ${TOP_PRODUCTS}`,
        this.db.$queryRaw<
          {
            id: number;
            product: string;
            supplier: string;
            units: Dec;
            min: Dec;
            avg: Dec;
            max: Dec;
          }[]
        >`
        WITH ${lines}
        SELECT s.product_id AS id, MAX(s.product_name) AS product, MAX(c.name) AS supplier,
               SUM(s.qty) AS units, MIN(${unitBuy}) AS min,
               SUM(${lineBuy}) / SUM(s.qty) AS avg, MAX(${unitBuy}) AS max
          FROM s JOIN purchase_orders o ON o.id = s.order_id
          JOIN purchase_suppliers c ON c.id = o.supplier_id ${oneProduct}
         GROUP BY s.product_id, o.supplier_id
         ORDER BY s.product_id, ${caps.costs ? Prisma.sql`avg` : Prisma.sql`o.supplier_id`} LIMIT 50`,
      ]);

    const hide = await this.contacts.hider(caps);
    const text = (v: Dec | null): string => new D(v ?? 0).toFixed(2);
    const cost = (v: Dec | null): string => maskCost(text(v), caps);
    const pay = (v: Dec | null): string | null =>
      caps.payments ? cost(v) : null;
    const [t] = totals;
    // From the rounded numbers, so the Payments card adds up on screen.
    const owedTotal = new D(t.owed ?? 0).toDecimalPlaces(2);
    const paidTotal = new D(t.paid ?? 0).toDecimalPlaces(2);
    const going = status.find((r) => r.status === 'processing');
    const receivedNone = Number(going?.nothing ?? 0);
    const receivedFully = Number(going?.everything ?? 0);
    return {
      currencyCode: m.currency,
      converted: m.converted,
      ordersCount: Number(t.n),
      buying: cost(t.buying),
      total: cost(owedTotal),
      paid: pay(paidTotal),
      credit: pay(owedTotal.sub(paidTotal)),
      selling: text(t.selling),
      margin: cost(t.margin),
      unitsOrdered: Number(t.ordered ?? 0),
      unitsReceived: Number(t.received ?? 0),
      unitsStocked: Number(t.stocked ?? 0),
      unitsReceiving: Number(t.receiving ?? 0),
      receivedNone,
      receivedPartly: Number(going?.n ?? 0) - receivedNone - receivedFully,
      receivedFully,
      avgDays: t.days === null ? null : new D(t.days).toFixed(1),
      overdue: Number(t.overdue ?? 0),
      byStatus: status.map((r) => ({ status: r.status, orders: Number(r.n) })),
      byMonth: byMonth.map((r) => ({
        month: months[Number(r.m) - 1].month,
        orders: Number(r.n),
        buying: cost(r.buying),
        paid: pay(r.paid),
      })),
      topSuppliers: suppliers.map((r) => ({
        supplierId: Number(r.id),
        name: hide.name(r.name),
        orders: Number(r.n),
        products: Number(r.products),
        total: cost(r.owed),
        credit: pay(new D(text(r.owed)).sub(text(r.paid))),
        paid: pay(r.paid),
        margin: cost(r.margin),
        marginPercent: cost(
          new D(r.selling).isZero()
            ? new D(0)
            : new D(r.margin).div(r.selling).mul(100),
        ),
      })),
      topProducts: products.map((r) => ({
        productId: Number(r.id),
        name: r.name,
        image: r.image,
        orders: Number(r.n),
        units: Number(r.units),
        currencyCode: r.currency,
        converted: Number(r.converted) === 1,
        selling: text(r.selling),
        buying: cost(r.buying),
        margin: cost(r.margin),
      })),
      unitCosts: costs.map((r) => ({
        productId: Number(r.id),
        product: r.product,
        supplier: hide.name(r.supplier),
        units: Number(r.units),
        min: cost(r.min),
        avg: cost(r.avg),
        max: cost(r.max),
      })),
    };
  }

  /** Every product of the filtered orders with the margin of one unit. */
  productsHealth(
    args: PurchaseHealthArgs,
    caps: PurchaseCaps,
  ): Promise<PurchaseProductHealthPageModel> {
    const search = args.productSearch?.trim() || undefined;
    return this.cache.read(
      'health',
      caps,
      {
        ...PurchaseReportsService.key(args),
        ps: search,
        cat: args.categoryId,
        max: args.maxMargin,
        dir: args.dir,
        page: args.page,
        per: args.perPage,
      },
      PURCHASE_TTL.list,
      async () => {
        const where = [Prisma.sql`1 = 1`];
        if (search)
          where.push(
            Prisma.sql`v.name LIKE ${`%${search.replace(/[\\%_]/g, '\\$&')}%`}`,
          );
        if (args.categoryId)
          where.push(Prisma.sql`p.category_id = ${args.categoryId}`);
        // Filtering or sorting by a hidden margin would tell it.
        if (caps.costs && typeof args.maxMargin === 'number')
          where.push(Prisma.sql`v.pct <= ${args.maxMargin}`);
        const found = Prisma.sql`
          FROM v LEFT JOIN products p ON p.id = v.id
          LEFT JOIN categories c ON c.id = p.category_id
         WHERE ${Prisma.join(where, ' AND ')}`;
        const products = await this.byProduct(args);
        const [count] = await this.db.$queryRaw<{ n: bigint }[]>`
          WITH ${products} SELECT COUNT(*) AS n ${found}`;
        const { skip, take, info } = paginate(args, Number(count.n));
        const rows = await this.db.$queryRaw<
          (ProductRow & { catEn: string | null; catAr: string | null })[]
        >`
          WITH ${products}
          SELECT v.*, c.name_en AS catEn, c.name_ar AS catAr ${found}
           ORDER BY ${
             !caps.costs
               ? Prisma.sql`v.n DESC`
               : args.dir === SortDir.asc
                 ? Prisma.sql`v.pct ASC`
                 : Prisma.sql`v.pct DESC`
           }, v.id
           LIMIT ${take} OFFSET ${skip}`;
        const names = new Map<number, string[]>();
        if (rows.length) {
          const hide = await this.contacts.hider(caps);
          const suppliers = await this.db.$queryRaw<
            { id: number; name: string }[]
          >`
            SELECT i.product_id AS id, z.name
              FROM purchase_orders o
              JOIN purchase_order_items i ON i.order_id = o.id
              JOIN purchase_suppliers z ON z.id = o.supplier_id
             WHERE ${COUNTED_ORDER_SQL} AND ${PurchaseReportsService.scope(args)}
               AND i.product_id IN (${Prisma.join(rows.map((r) => r.id))})
             GROUP BY i.product_id, z.id, z.name
             ORDER BY COUNT(DISTINCT o.id) DESC, z.id`;
          for (const r of suppliers) {
            const id = Number(r.id);
            names.set(id, [...(names.get(id) ?? []), hide.name(r.name)]);
          }
        }
        return {
          pageInfo: info,
          rows: rows.map((r) => {
            const units = new D(r.units);
            const each = (v: Dec): string => new D(v).div(units).toFixed(2);
            return {
              productId: Number(r.id),
              name: r.name,
              image: r.image,
              categoryEn: r.catEn,
              categoryAr: r.catAr,
              orders: Number(r.n),
              suppliers: names.get(Number(r.id)) ?? [],
              currencyCode: r.currency,
              buying: maskCost(each(r.buying), caps),
              selling: each(r.selling),
              margin: maskCost(each(r.margin), caps),
              marginPercent: maskCost(new D(r.pct).toFixed(2), caps),
            };
          }),
        };
      },
    );
  }

  /** One product inside the filtered orders: each order, and each supplier. */
  productBreakdown(
    args: PurchaseMoneyArgs,
    caps: PurchaseCaps,
  ): Promise<PurchaseProductBreakdownModel> {
    if (!args.productId) throw AppException.validation('Pick a product.');
    return this.cache.read(
      'health-product',
      caps,
      PurchaseReportsService.key(args),
      PURCHASE_TTL.list,
      async () => {
        const lines = PurchaseReportsService.lines(
          PurchaseReportsService.scope(args),
        );
        const one = PurchaseReportsService.oneProduct(args);
        const [orders, suppliers, hide] = await Promise.all([
          this.db.$queryRaw<
            {
              id: bigint;
              status: PurchaseOrderStatus;
              currency: string;
              buying: Dec;
              selling: Dec;
              pct: Dec;
            }[]
          >`
            WITH ${lines}
            SELECT o.id, o.status, o.currency_code AS currency,
                   SUM(s.buying) / SUM(s.qty) AS buying, SUM(s.selling) / SUM(s.qty) AS selling,
                   COALESCE(SUM(s.margin) / NULLIF(SUM(s.selling), 0), 0) * 100 AS pct
              FROM s JOIN purchase_orders o ON o.id = s.order_id ${one}
             GROUP BY o.id, o.status, o.currency_code
             ORDER BY o.id DESC LIMIT ${MAX_BREAKDOWN}`,
          this.db.$queryRaw<
            {
              name: string | null;
              currency: string;
              buying: Dec;
              selling: Dec;
            }[]
          >`
            WITH ${lines}
            SELECT z.name, o.currency_code AS currency,
                   SUM(s.buying) / SUM(s.qty) AS buying, SUM(s.selling) / SUM(s.qty) AS selling
              FROM s JOIN purchase_orders o ON o.id = s.order_id
              LEFT JOIN purchase_suppliers z ON z.id = o.supplier_id ${one}
             GROUP BY z.id, z.name, o.currency_code
             ORDER BY z.name, o.currency_code LIMIT ${MAX_BREAKDOWN}`,
          this.contacts.hider(caps),
        ]);
        const text = (v: Dec): string => new D(v).toFixed(2);
        const cost = (v: Dec): string => maskCost(text(v), caps);
        return {
          orders: orders.map((r) => ({
            orderId: String(r.id),
            ref: orderRef(r.id),
            status: r.status,
            currencyCode: r.currency,
            buying: cost(r.buying),
            selling: text(r.selling),
            marginPercent: cost(r.pct),
          })),
          suppliers: suppliers.map((r) => ({
            supplier: r.name ? hide.name(r.name) : '—',
            currencyCode: r.currency,
            buying: cost(r.buying),
            selling: text(r.selling),
          })),
        };
      },
    );
  }
}
