import { Injectable } from '@nestjs/common';
import { AdminExportService } from '../admin/admin.export.service';
import { SortDir } from '../admin/admin.args';
import type { ExportJobModel } from '../admin/admin.models';
import { AppException } from '../common/errors/app.exception';
import {
  clientOf,
  PurchasePapers,
  type ListPaper,
  type PaperBook,
} from './paper/purchase-papers';
import type { PurchaseCaps } from './purchases.access';
import { orderRef } from './purchases.calc';
import {
  deliveryTable,
  itemTable,
  num,
  oneOf,
  orderTable,
  paymentTable,
  STATUS,
  toExcel,
  type Cell,
  type Col,
  type Table,
} from './purchase-tables';
import { cairoDay, purchaseWindow, windowLabel } from './purchases.time';
import type {
  PurchaseExportFormat,
  PurchaseManifestInput,
  PurchaseMoneyArgs,
  PurchaseWalletArgs,
  PurchaseOrdersArgs,
  PurchaseProductsArgs,
  PurchaseSuppliersArgs,
} from './purchases.inputs';
import { walletOrders } from './purchase-orders.where';
import type {
  PurchaseAnalyticsModel,
  PurchaseProductHealthModel,
  PurchaseOrderDetailModel,
  PurchaseOrderRowModel,
} from './purchases.models';
import { PurchaseOrdersService } from './purchase-orders.service';
import { PurchaseProductsService } from './purchase-products.service';
import { PurchaseReportsService } from './purchase-reports.service';
import { PurchaseSuppliersService } from './purchase-suppliers.service';

const CHUNK = 200;
const MAX_XLSX = 50_000;
/** A longer PDF is one nobody reads. The file says when it was cut. */
const MAX_PDF = 5_000;
/** The wallet prints a page an order. */
const MAX_PAPERS = 1_000;
const PAPER_CHUNK = 50;

interface SummaryLine {
  label: string;
  value: string;
}
interface Doc {
  title: string;
  file: string;
  window: string;
  summary?: SummaryLine[];
  tables: Table[];
  /** The tabs of the Excel, when they are not the tables of the PDF. */
  tabs?: Table[];
}

/**
 * Every export of the section, PDF or Excel. Rows come from the same list
 * services as the screen with the same caps, so a file never holds a phone, a
 * cost or a payment its reader could not see on the page.
 */
/** 1,234,567 but 1,234,567.50: decimals only when there are some. */
const amount = (v: number): string =>
  v.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
    maximumFractionDigits: 2,
  });

const ordersFound = (a: PurchaseAnalyticsModel): number =>
  a.byStatus.reduce((n, s) => n + s.orders, 0);

@Injectable()
export class PurchaseExportService {
  constructor(
    private readonly jobs: AdminExportService,
    private readonly papers: PurchasePapers,
    private readonly suppliersSvc: PurchaseSuppliersService,
    private readonly productsSvc: PurchaseProductsService,
    private readonly ordersSvc: PurchaseOrdersService,
    private readonly reports: PurchaseReportsService,
  ) {}

  private start(
    ownerId: bigint,
    format: PurchaseExportFormat,
    file: string,
    window: string,
    build: (max: number) => Promise<Doc>,
    /** A paper of its own instead of the plain list, PDF only. */
    paper?: () => Promise<Buffer>,
  ): Promise<ExportJobModel> {
    const stamp = cairoDay();
    return this.jobs.startCustom(
      {
        ownerId,
        filename: `${file}-${stamp}.${format}`,
        windowLabel: window,
        ext: format,
      },
      async (progress) => {
        await progress(1, 4);
        if (format === 'pdf') {
          if (paper) return paper();
          const doc = await build(MAX_PDF);
          await progress(3, 4);
          return this.papers.list(PurchaseExportService.listOf(doc));
        }
        const doc = await build(MAX_XLSX);
        await progress(3, 4);
        return this.jobs.encodeTables((doc.tabs ?? doc.tables).map(toExcel));
      },
    );
  }

  private static listOf(doc: Doc): ListPaper {
    return {
      title: doc.title,
      window: doc.window,
      facts: (doc.summary ?? []).map((l) => [l.label, l.value]),
      tables: doc.tables.map((all) => {
        const t = { ...all, columns: all.columns.filter((c) => !c.excel) };
        return {
          name: t.name,
          uncounted: t.uncounted,
          cut: t.rows.length >= MAX_PDF,
          columns: t.columns.map((c) => ({
            label: c.label,
            end: c.type !== undefined,
            words: c.words ?? false,
            sum: c.type === 'number' && !c.unit && t.totals !== false,
          })),
          rows: t.rows.map((r) =>
            t.columns.map((c) => {
              const v = r[c.key];
              return c.type === 'number' && typeof v === 'number'
                ? amount(v)
                : v;
            }),
          ),
        };
      }),
    };
  }

  private async all<T>(
    max: number,
    page: (
      page: number,
      perPage: number,
    ) => Promise<{ rows: T[]; pageInfo: { totalPages: number } }>,
  ): Promise<T[]> {
    const out: T[] = [];
    for (let p = 1; out.length < max; p += 1) {
      const r = await page(p, CHUNK);
      out.push(...r.rows);
      if (p >= r.pageInfo.totalPages) break;
    }
    return out.slice(0, max);
  }

  private static window(
    args: Pick<PurchaseMoneyArgs, 'datePreset' | 'dateFrom' | 'dateTo'>,
  ): string {
    return windowLabel(purchaseWindow(args));
  }

  // ── Lists ─────────────────────────────────────────────────────────────────

  suppliers(
    args: PurchaseSuppliersArgs,
    format: PurchaseExportFormat,
    me: bigint,
    caps: PurchaseCaps,
  ): Promise<ExportJobModel> {
    const window = PurchaseExportService.window(args);
    return this.start(me, format, 'purchase-suppliers', window, async (max) => {
      const rows = await this.all(max, (page, perPage) =>
        this.suppliersSvc.list({ ...args, page, perPage }, caps),
      );
      return {
        title: 'Suppliers',
        file: 'purchase-suppliers',
        window,
        tables: [
          {
            name: 'Suppliers',
            totals: oneOf(rows.map((r) => r.balanceCurrency)),
            columns: [
              { key: 'id', label: 'ID', type: 'int' },
              { key: 'name', label: 'Name' },
              { key: 'phone', label: 'Phone' },
              { key: 'email', label: 'Email' },
              { key: 'countries', label: 'Countries' },
              { key: 'orders', label: 'Orders', type: 'int' },
              { key: 'products', label: 'Products', type: 'int' },
              ...(caps.payments
                ? ([
                    { key: 'total', label: 'Total', type: 'number' },
                    { key: 'credit', label: 'Credit', type: 'number' },
                    { key: 'paid', label: 'Paid', type: 'number' },
                  ] as Col[])
                : []),
              { key: 'currency', label: 'Currency' },
            ],
            rows: rows.map((r) => ({
              id: r.id,
              name: r.name,
              phone: r.phone,
              email: r.email,
              countries: r.countries.map((c) => c.code).join(', '),
              orders: r.ordersCount,
              products: r.productsTotal,
              total: num(r.total),
              credit: num(r.credit),
              paid: num(r.paid),
              currency: r.balanceCurrency,
            })),
          },
        ],
      };
    });
  }

  products(
    args: PurchaseProductsArgs,
    format: PurchaseExportFormat,
    me: bigint,
    caps: PurchaseCaps,
  ): Promise<ExportJobModel> {
    const window = PurchaseExportService.window(args);
    return this.start(me, format, 'purchase-products', window, async (max) => {
      const rows = await this.all(max, (page, perPage) =>
        this.productsSvc.list({ ...args, page, perPage }, caps),
      );
      return {
        title: 'Products',
        file: 'purchase-products',
        window,
        tables: [
          {
            name: 'Products',
            totals: false,
            columns: [
              { key: 'id', label: 'ID', type: 'int' },
              { key: 'title', label: 'Name' },
              { key: 'category', label: 'Category' },
              { key: 'markets', label: 'Markets' },
              { key: 'sku', label: 'SKU' },
              { key: 'stock', label: 'Stock', type: 'int' },
              ...(caps.costs
                ? ([
                    { key: 'buying', label: 'Buying', type: 'number' },
                    { key: 'buyingCurrency', label: 'Buying currency' },
                  ] as Col[])
                : []),
              { key: 'selling', label: 'Selling', type: 'number' },
              { key: 'sellingCurrency', label: 'Selling currency' },
            ],
            rows: rows.map((r) => ({
              id: r.id,
              title: r.title,
              category: r.categoryName,
              markets: r.markets.map((c) => c.code).join(', '),
              sku: r.skuCode,
              stock: r.skuStock,
              buying: num(r.price?.buying ?? null),
              buyingCurrency: r.price?.buying ? r.price.buyingCurrency : null,
              selling: num(r.price?.selling ?? null),
              sellingCurrency: r.price?.selling
                ? r.price.sellingCurrency
                : null,
            })),
          },
        ],
      };
    });
  }

  orders(
    args: PurchaseOrdersArgs,
    format: PurchaseExportFormat,
    me: bigint,
    caps: PurchaseCaps,
  ): Promise<ExportJobModel> {
    const window = PurchaseExportService.window(args);
    return this.start(me, format, 'purchase-orders', window, async (max) => ({
      title: 'Purchase orders',
      file: 'purchase-orders',
      window,
      tables: [
        orderTable(
          await this.all(max, (page, perPage) =>
            this.ordersSvc.list({ ...args, page, perPage }, caps),
          ),
          { caps, countries: await this.suppliersSvc.countries() },
        ),
      ],
    }));
  }

  // ── Wallets and analytics ─────────────────────────────────────────────────

  /** The company's wallet, or one supplier's: orders, their products, payments, deliveries. */
  wallet(
    args: PurchaseWalletArgs,
    format: PurchaseExportFormat,
    me: bigint,
    caps: PurchaseCaps,
  ): Promise<ExportJobModel> {
    const window = PurchaseExportService.window(args);
    return this.start(
      me,
      format,
      args.supplierId
        ? `supplier-wallet-${args.supplierId}`
        : 'purchase-wallet',
      window,
      async (max) => {
        const ids = (await this.walletOrders(max, args, caps)).map((r) =>
          BigInt(r.id),
        );
        const orders: PurchaseOrderDetailModel[] = [];
        for await (const page of this.details(ids, caps)) orders.push(...page);
        const tables = await this.orderTabs(orders, caps, !!args.supplierId);
        return {
          title: 'Purchases wallet',
          file: 'purchase-wallet',
          window,
          tables,
        };
      },
      () => this.walletPaper(args, caps),
    );
  }

  /** Orders in full, a few at a time. */
  private async *details(
    ids: bigint[],
    caps: PurchaseCaps,
  ): AsyncGenerator<PurchaseOrderDetailModel[]> {
    for (let i = 0; i < ids.length; i += PAPER_CHUNK)
      yield await this.ordersSvc.details(ids.slice(i, i + PAPER_CHUNK), caps);
  }

  /** One tab per kind of record; `Order` ties them together. */
  private async orderTabs(
    orders: PurchaseOrderDetailModel[],
    caps: PurchaseCaps,
    theirs = false,
    bank = false,
  ): Promise<Table[]> {
    return [
      orderTable(
        orders.map((d) => d.order),
        {
          caps,
          countries: await this.suppliersSvc.countries(),
          theirs,
          details: orders,
          bank,
        },
      ),
      itemTable(orders, caps, theirs),
      ...(caps.payments ? [paymentTable(orders)] : []),
      deliveryTable(orders),
    ];
  }

  /** The wallet as papers, an order each. */
  private async walletPaper(
    args: PurchaseWalletArgs,
    caps: PurchaseCaps,
  ): Promise<Buffer> {
    // One more than we print tells whether something was left out.
    const rows = await this.walletOrders(MAX_PAPERS + 1, args, caps);
    const ids = rows.slice(0, MAX_PAPERS).map((r) => BigInt(r.id));
    return this.papers.wallet(
      this.details(ids, caps),
      ids.length,
      args.supplierId ? 'supplier' : 'company',
      (page) => this.book(page),
      caps,
      rows.length > MAX_PAPERS ? `أول ${MAX_PAPERS} طلب فقط.` : undefined,
    );
  }

  private walletOrders(
    max: number,
    args: PurchaseWalletArgs,
    caps: PurchaseCaps,
  ): Promise<PurchaseOrderRowModel[]> {
    return this.all(max, (page, perPage) =>
      this.ordersSvc.list(
        { ...walletOrders(args), sort: undefined, page, perPage },
        caps,
      ),
    );
  }

  /** Country and product names the papers of these orders need. */
  private async book(orders: PurchaseOrderDetailModel[]): Promise<PaperBook> {
    const [countries, titles] = await Promise.all([
      this.suppliersSvc.countries(),
      this.ordersSvc.arabicTitles(
        orders.flatMap((d) => d.items.map((i) => i.productId)),
      ),
    ]);
    return { countries, titles };
  }

  analytics(
    args: PurchaseMoneyArgs,
    format: PurchaseExportFormat,
    me: bigint,
    caps: PurchaseCaps,
  ): Promise<ExportJobModel> {
    const window = PurchaseExportService.window(args);
    return this.start(me, format, 'purchase-analytics', window, async (max) => {
      const a = await this.reports.analytics(args, caps);
      const health = caps.costs
        ? await this.all(max, (page, perPage) =>
            this.reports.productsHealth(
              { ...args, dir: SortDir.asc, page, perPage },
              caps,
            ),
          )
        : [];
      const money = (label: string, v: string | null): SummaryLine[] =>
        v === null
          ? []
          : [{ label, value: `${amount(Number(v))} ${a.currencyCode}` }];
      const summary: SummaryLine[] = [
        { label: 'Orders', value: String(ordersFound(a)) },
        { label: 'Counted orders', value: String(a.ordersCount) },
        ...money('Total Payments', a.total),
        ...money('Paid', a.paid),
        ...money('Credit', a.credit),
        ...money('Buying', a.buying),
        ...money('Selling', a.selling),
        ...money('Margin', a.margin),
        { label: 'Units ordered', value: String(a.unitsOrdered) },
        { label: 'Units received', value: String(a.unitsReceived) },
        { label: 'Units added to stock', value: String(a.unitsStocked) },
        { label: 'Average days to receive', value: a.avgDays ?? '-' },
        { label: 'Overdue orders', value: String(a.overdue) },
      ];
      const row = (
        section: string,
        name: string,
        v: Partial<
          Record<
            'orders' | 'units' | 'buying' | 'paid' | 'credit' | 'margin',
            Cell
          >
        >,
      ): Record<string, Cell> => ({
        section,
        name,
        orders: null,
        units: null,
        buying: null,
        paid: null,
        credit: null,
        margin: null,
        ...v,
      });
      const rows = [
        ...a.byStatus.map((s) =>
          row('Status', STATUS[s.status], { orders: s.orders }),
        ),
        ...a.byMonth.map((m) =>
          row('Month', m.month, {
            orders: m.orders,
            buying: num(m.buying),
            paid: num(m.paid),
          }),
        ),
        ...a.topSuppliers.map((s) =>
          row('Supplier', s.name, {
            orders: s.orders,
            paid: num(s.paid),
            credit: num(s.credit),
            margin: num(s.margin),
          }),
        ),
        ...a.topProducts.map((p) =>
          // Its money is in its own currency, not the column's.
          row('Product', `${p.name} (${p.currencyCode})`, {
            orders: p.orders,
            units: p.units,
            buying: num(p.buying),
            margin: num(p.margin),
          }),
        ),
      ];
      const unitCost: Table = {
        name: 'Unit cost',
        totals: false,
        columns: [
          { key: 'product', label: 'Product' },
          { key: 'supplier', label: 'Supplier' },
          { key: 'units', label: 'Units', type: 'int' },
          { key: 'min', label: 'Lowest', type: 'number' },
          { key: 'avg', label: 'Average', type: 'number' },
          { key: 'max', label: 'Highest', type: 'number' },
          { key: 'currency', label: 'Currency', excel: true },
        ],
        rows: a.unitCosts.map((c) => ({
          product: c.product,
          supplier: c.supplier,
          units: c.units,
          min: num(c.min),
          avg: num(c.avg),
          max: num(c.max),
          currency: a.currencyCode,
        })),
      };
      return {
        title: 'Purchases analytics',
        file: 'purchase-analytics',
        window,
        summary,
        tables: [
          {
            name: 'Details',
            totals: false,
            columns: [
              { key: 'section', label: 'Section', words: true },
              { key: 'name', label: 'Name', words: true },
              { key: 'orders', label: 'Orders', type: 'int' },
              { key: 'units', label: 'Units', type: 'int' },
              {
                key: 'buying',
                label: `Buying (${a.currencyCode})`,
                type: 'number',
              },
              { key: 'paid', label: 'Paid', type: 'number' },
              { key: 'credit', label: 'Credit', type: 'number' },
              { key: 'margin', label: 'Margin', type: 'number' },
            ],
            rows,
          },
          unitCost,
        ],
        tabs: [
          ...PurchaseExportService.analyticsTabs(a),
          ...(caps.costs ? [PurchaseExportService.healthTab(health)] : []),
          unitCost,
        ],
      };
    });
  }

  private static analyticsTabs(a: PurchaseAnalyticsModel): Table[] {
    const text = (key: string, label: string): Col => ({ key, label });
    const count = (key: string, label: string): Col => ({
      key,
      label,
      type: 'int',
    });
    const money = (key: string, label: string): Col => ({
      key,
      label,
      type: 'number',
    });
    const currency = a.currencyCode;
    return [
      {
        name: 'Summary',
        totals: false,
        columns: [
          count('orders', 'Orders'),
          count('counted', 'Counted orders'),
          money('total', 'Total Payments'),
          money('paid', 'Paid'),
          money('credit', 'Credit'),
          money('buying', 'Buying'),
          money('selling', 'Selling'),
          money('margin', 'Margin'),
          text('currency', 'Currency'),
          count('ordered', 'Units ordered'),
          count('receiving', 'Units receiving'),
          count('received', 'Units received'),
          count('stocked', 'Units added to stock'),
          money('days', 'Average days to receive'),
          count('overdue', 'Overdue orders'),
        ],
        rows: [
          {
            orders: ordersFound(a),
            counted: a.ordersCount,
            total: num(a.total),
            paid: num(a.paid),
            credit: num(a.credit),
            buying: num(a.buying),
            selling: num(a.selling),
            margin: num(a.margin),
            currency,
            ordered: a.unitsOrdered,
            receiving: a.unitsReceiving,
            received: a.unitsReceived,
            stocked: a.unitsStocked,
            days: num(a.avgDays),
            overdue: a.overdue,
          },
        ],
      },
      {
        name: 'Status',
        columns: [text('status', 'Status'), count('orders', 'Orders')],
        rows: a.byStatus.map((s) => ({
          status: STATUS[s.status],
          orders: s.orders,
        })),
      },
      {
        name: 'Processing',
        columns: [text('state', 'Receiving'), count('orders', 'Orders')],
        rows: [
          { state: 'Non-Received', orders: a.receivedNone },
          { state: 'Partial Receiving', orders: a.receivedPartly },
          { state: 'Received', orders: a.receivedFully },
        ],
      },
      {
        name: 'Months',
        columns: [
          text('month', 'Month'),
          count('orders', 'Orders'),
          money('buying', 'Buying'),
          money('paid', 'Paid'),
          text('currency', 'Currency'),
        ],
        rows: a.byMonth.map((m) => ({
          month: m.month,
          orders: m.orders,
          buying: num(m.buying),
          paid: num(m.paid),
          currency,
        })),
      },
      {
        name: 'Suppliers',
        columns: [
          text('name', 'Supplier'),
          count('orders', 'Orders'),
          count('products', 'Products'),
          money('total', 'Total Payments'),
          money('credit', 'Credit'),
          money('paid', 'Paid'),
          money('margin', 'Margin'),
          { ...money('percent', 'Margin %'), unit: true },
          text('currency', 'Currency'),
        ],
        rows: a.topSuppliers.map((s) => ({
          name: s.name,
          orders: s.orders,
          products: s.products,
          total: num(s.total),
          credit: num(s.credit),
          paid: num(s.paid),
          margin: num(s.margin),
          percent: num(s.marginPercent),
          currency,
        })),
      },
      {
        name: 'Top Products',
        // Each row has its own currency, so a total would mix them.
        totals: false,
        columns: [
          count('rank', '#'),
          text('name', 'Product'),
          count('orders', 'Orders'),
          count('units', 'Units'),
          money('selling', 'Selling'),
          money('buying', 'Buying'),
          money('margin', 'Profit'),
          { ...money('percent', 'Profit %'), unit: true },
          text('currency', 'Currency'),
        ],
        rows: a.topProducts.map((p, i) => ({
          rank: i + 1,
          name: p.name,
          orders: p.orders,
          units: p.units,
          selling: num(p.selling),
          buying: num(p.buying),
          margin: num(p.margin),
          percent:
            p.margin === null
              ? null
              : Number(p.selling)
                ? Math.round((Number(p.margin) / Number(p.selling)) * 1e4) / 100
                : 0,
          currency: p.currencyCode,
        })),
      },
    ];
  }

  private static healthTab(rows: PurchaseProductHealthModel[]): Table {
    return {
      name: 'Products Health',
      totals: false,
      columns: [
        { key: 'name', label: 'Product' },
        { key: 'category', label: 'Category' },
        { key: 'orders', label: 'Orders', type: 'int' },
        { key: 'suppliers', label: 'Suppliers' },
        { key: 'buying', label: 'Buying', type: 'number' },
        { key: 'selling', label: 'Selling', type: 'number' },
        { key: 'percent', label: 'Margin %', type: 'number' },
        { key: 'margin', label: 'Margin', type: 'number' },
        { key: 'currency', label: 'Currency' },
      ],
      rows: rows.map((r) => ({
        name: r.name,
        category: r.categoryEn,
        orders: r.orders,
        suppliers: r.suppliers.join(', '),
        buying: num(r.buying),
        selling: num(r.selling),
        percent: num(r.marginPercent),
        margin: num(r.margin),
        currency: r.currencyCode,
      })),
    };
  }

  // ── Order papers ──────────────────────────────────────────────────────────

  document(
    orderId: bigint,
    format: PurchaseExportFormat,
    me: bigint,
    caps: PurchaseCaps,
  ): Promise<ExportJobModel> {
    const ref = orderRef(orderId);
    return this.start(
      me,
      format,
      ref,
      ref,
      async () => ({
        title: `Purchase order ${ref}`,
        file: ref,
        window: ref,
        tables: await this.orderTabs(
          [await this.ordersSvc.detail(orderId, caps)],
          caps,
          false,
          true,
        ),
      }),
      async () => {
        const d = await this.ordersSvc.detail(orderId, caps);
        return this.papers.order(d, await this.book([d]), caps);
      },
    );
  }

  /** What travels: no prices on it. */
  async manifest(
    input: PurchaseManifestInput,
    me: bigint,
    caps: PurchaseCaps,
  ): Promise<ExportJobModel> {
    const d = await this.ordersSvc.detail(BigInt(input.orderId), caps);
    const items = new Map(d.items.map((i) => [i.id, i]));
    const rows = input.lines
      .filter((l) => l.qty > 0)
      .map((l) => {
        const i = items.get(l.itemId);
        if (!i)
          throw AppException.conflict(
            'The products of this order changed. Reload.',
          );
        if (l.qty > i.qty)
          throw AppException.validation(
            `${i.skuCode}: the order has ${i.qty} units.`,
          );
        const last = d.deliveries
          .filter((x) =>
            x.lines.some((y) => y.skuCode === i.skuCode && y.qty > 0),
          )
          .map((x) => x.receivedAt)
          .sort()
          .pop();
        return {
          product: i.skuVariant
            ? `${i.productName} - ${i.skuVariant}`
            : i.productName,
          cartons: l.cartons ?? null,
          qty: l.qty,
          // Never more than what really arrived, nor than what is being sent.
          received: Math.min(l.received ?? 0, i.receivedQty, l.qty),
          receivedAt: last ?? null,
        };
      });
    if (rows.length === 0)
      throw AppException.validation('Enter at least one unit.');
    const o = d.order;
    const countries = await this.suppliersSvc.countries();
    return this.jobs.startCustom(
      {
        ownerId: me,
        filename: `${o.ref}-manifest-${cairoDay()}.pdf`,
        windowLabel: o.ref,
        ext: 'pdf',
      },
      () =>
        this.papers.manifest({
          ref: o.ref,
          client: input.client ?? clientOf(d),
          country:
            o.toCountryId === null
              ? null
              : (countries.get(o.toCountryId)?.nameEn ?? null),
          station: input.courier ?? null,
          codes: input.codes ?? o.codes,
          lines: rows,
        }),
    );
  }
}
