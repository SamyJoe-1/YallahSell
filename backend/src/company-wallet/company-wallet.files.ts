import { Injectable } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import {
  AdminExportService,
  type ExportColumn,
} from '../admin/admin.export.service';
import type { ExportJobModel } from '../admin/admin.models';
import { DatePreset } from '../admin/admin.args';
import { describeWindow, resolveDateWindow } from '../admin/admin.util';
import { PdfDocumentService } from '../export/pdf-document.service';
import { detailsText } from '../wallet/manual-txn';
import { WalletTxnKindGql, WalletTxnStatusGql } from '../wallet/wallet.models';
import { WalletService } from '../wallet/wallet.service';
import {
  CompanyWalletService,
  factorOf,
  inCurrency,
  type ShowIn,
} from './company-wallet.service';
import type {
  CompanyWalletArgs,
  CompanyWalletCardModel,
} from './company-wallet.models';

const D = Prisma.Decimal;
const FILE = 'Yallahsell_Wallet';
/** Lines printed in one PDF. The summary on top always covers everything. */
const PDF_LINES = 25_000;
const PDF_PAGE = 1_000;

/**
 * The two files of the Yallahsell Wallet: the Excel export and the printed
 * statement. Both read the table's own rows with the table's own filters.
 * No cache: a file is built fresh each time.
 */
@Injectable()
export class CompanyWalletFilesService {
  constructor(
    private readonly service: CompanyWalletService,
    private readonly wallet: WalletService,
    private readonly jobs: AdminExportService,
    private readonly pdf: PdfDocumentService,
  ) {}

  // ── Excel ──────────────────────────────────────────────────────────────────

  async startExport(
    args: CompanyWalletArgs,
    viewerId: bigint,
  ): Promise<ExportJobModel> {
    const [pii, show, summary] = await Promise.all([
      this.service.canSeeNames(viewerId),
      this.service.showIn(args.showIn),
      this.service.summary(args),
    ]);
    // Local money gets a total only when the whole file is one currency. The
    // USD columns always have one.
    const oneCurrency = summary.totals.length <= 1;
    const fetchPage = this.sheet(args, pii, show);
    return this.jobs.start(
      {
        kind: 'company-wallet',
        fileBase: FILE,
        columns: this.columns(args, oneCurrency),
        args,
        ownerId: viewerId,
      },
      fetchPage,
    );
  }

  columns(args: CompanyWalletArgs, oneCurrency: boolean): ExportColumn[] {
    // `sumIf` on a value no row has = shown, never added up.
    const local = oneCurrency
      ? {}
      : { sumIf: { key: 'currencyCode', value: '-' } };
    const money = (key: string, label: string, width = 14): ExportColumn => ({
      key,
      label,
      type: 'number',
      width,
      ...local,
    });
    return [
      { key: 'id', label: 'ID', type: 'int', width: 10 },
      {
        key: 'createdAt',
        label: 'Date',
        type: 'date',
        width: 20,
        filter: true,
      },
      { key: 'userLabel', label: 'Merchant', width: 26, filter: true },
      { key: 'month', label: 'Month', width: 16, filter: true },
      { key: 'label', label: 'Label', width: 26 },
      { key: 'orderId', label: 'Order ID', type: 'int', width: 14 },
      { key: 'product', label: 'Product', width: 34 },
      { key: 'status', label: 'Status', width: 12 },
      money('codAmount', 'COD Amount'),
      ...this.service
        .feeColumns(args)
        .map((f) => money(`fee:${f.key}`, f.label, 16)),
      money('feeOther', 'Other fees'),
      money('feesTotal', 'Total Fees'),
      money('withdrawn', 'Withdrawn'),
      { key: 'currencyCode', label: 'Currency', width: 10 },
      { key: 'codBase', label: 'COD (USD)', type: 'number', width: 14 },
      { key: 'feesBase', label: 'Total Fees (USD)', type: 'number', width: 17 },
      {
        key: 'withdrawnBase',
        label: 'Withdrawn (USD)',
        type: 'number',
        width: 17,
      },
      { key: 'note', label: 'Note', width: 30 },
      { key: 'detailsText', label: 'Details', width: 34 },
      { key: 'decidedAt', label: 'Decided', type: 'date', width: 20 },
    ];
  }

  /** Pages of sheet rows. The money of an order sits on one row only. */
  sheet(args: CompanyWalletArgs, pii: boolean, show: ShowIn | null) {
    const keys = this.service.feeColumns(args).map((f) => f.key);
    let carriers: Promise<Set<string>> | undefined;
    return async (page: number, perPage: number) => {
      carriers ??= this.service.moneyRows(args);
      const r = await this.service.loadPage({ ...args, page, perPage }, pii);
      const [money, parts, products] = await Promise.all([
        carriers,
        this.service.feeParts(
          r.rows.map((x) => x.id),
          keys,
        ),
        this.wallet.productsByOrder(r.rows),
      ]);
      return {
        total: r.pageInfo.total,
        consumed: r.rows.length,
        rows: r.rows.map((row) => {
          const approved = row.status === WalletTxnStatusGql.approved;
          const out: Record<string, unknown> = {
            id: row.id,
            createdAt: row.createdAt,
            month: monthOf(row.createdAt),
            userLabel: row.userLabel,
            label: row.label,
            orderId: row.orderId,
            product: row.orderId ? (products.get(row.orderId) ?? null) : null,
            status: row.status,
            currencyCode: show?.code ?? row.currencyCode ?? 'USD',
            note: row.note,
            detailsText: detailsText(row.details),
            decidedAt: row.decidedAt,
          };
          // Added up in the row's own money, written in the picked currency. USD
          // fees are rounded per order, as on the cards.
          const f = factorOf(row, show);
          const shown = (v: Prisma.Decimal): string =>
            v.mul(f).toFixed(f.eq(1) || show?.code === 'USD' ? 2 : 4);
          const p = parts.get(row.id);
          const isStoreFee = row.kind === WalletTxnKindGql.store_fee;
          if (isStoreFee ? approved : money.has(row.id)) {
            const rate = new D(p?.rate ?? 0);
            const usd = (v: Prisma.Decimal): Prisma.Decimal =>
              isStoreFee ? v : rate.isZero() ? new D(0) : v.div(rate);
            if (row.codCounts && row.codAmount !== null) {
              out.codAmount = new D(row.codAmount)
                .mul(f)
                .toFixed(f.eq(1) ? 2 : 4);
              out.codBase = usd(new D(row.codAmount)).toFixed(6);
            }
            const total = new D(row.feesTotal ?? 0);
            let other = total;
            for (const [k, v] of p?.fees ?? []) {
              if (v.isZero()) continue;
              out[`fee:${k}`] = shown(v);
              other = other.sub(v);
            }
            if (!other.isZero()) out.feeOther = shown(other);
            if (!total.isZero()) {
              out.feesTotal = shown(total);
              out.feesBase = usd(total).toFixed(2);
            }
          }
          const base = new D(row.grossBase);
          if (
            row.kind === WalletTxnKindGql.payout &&
            approved &&
            base.isNegative()
          ) {
            out.withdrawn = new D(inCurrency(row, show).grossSrc ?? base)
              .neg()
              .toFixed(2);
            out.withdrawnBase = base.neg().toFixed(2);
          }
          return out;
        }),
      };
    };
  }

  // ── PDF ────────────────────────────────────────────────────────────────────

  async startStatement(
    args: CompanyWalletArgs,
    viewerId: bigint,
  ): Promise<ExportJobModel> {
    const pii = await this.service.canSeeNames(viewerId);
    const window = describeWindow(
      resolveDateWindow(
        args.datePreset ?? DatePreset.all,
        args.dateFrom,
        args.dateTo,
      ),
    );
    const stamp = new Date().toISOString().slice(0, 10);
    return this.jobs.startCustom(
      {
        ownerId: viewerId,
        filename: `${FILE}_${stamp}.pdf`,
        windowLabel: window,
        ext: 'pdf',
      },
      (progress) => this.statement(args, pii, window, progress),
    );
  }

  async statement(
    args: CompanyWalletArgs,
    pii: boolean,
    window: string,
    progress: (done: number, total: number) => Promise<void>,
  ): Promise<Buffer> {
    const [summary, show] = await Promise.all([
      this.service.summary(args),
      this.service.showIn(args.showIn),
    ]);
    const lines: Awaited<ReturnType<CompanyWalletService['loadPage']>>['rows'] =
      [];
    let total = 0;
    for (let page = 1; lines.length < PDF_LINES; page++) {
      const r = await this.service.loadPage(
        { ...args, page, perPage: PDF_PAGE },
        pii,
      );
      total = r.pageInfo.total;
      lines.push(...r.rows.map((x) => inCurrency(x, show)));
      await progress(lines.length, Math.min(total, PDF_LINES));
      if (page >= r.pageInfo.totalPages) break;
    }
    // The PDF font has no arrow glyph.
    const period = window.replace(' → ', ' to ');
    const fees = args.feeKeys?.length
      ? this.service.feeColumns(args).map((f) => f.label)
      : [];
    return this.pdf.render({
      title: 'Yallahsell Wallet',
      meta: [
        `Period: ${period}`,
        ...(args.merchantIds?.length
          ? [`Merchants: ${args.merchantIds.map((x) => `#${x}`).join(', ')}`]
          : []),
        ...(fees.length ? [`Fees: ${fees.join(', ')}`] : []),
        ...(show ? [`Currency: ${show.code}`] : []),
        `Generated: ${dateTime(new Date())}`,
      ],
      summary: [
        {
          label: 'Total Orders',
          value: cardText(summary.orders),
          strong: true,
        },
        { label: 'Total Fees', value: cardText(summary.fees), strong: true },
        {
          label: 'Total Withdrawn',
          value: cardText(summary.withdrawn),
          strong: true,
        },
        ...(summary.totals.length > 1
          ? summary.totals.map((t) => ({
              label: `In ${t.currencyCode}`,
              value: `COD ${money(t.cod)}, fees ${money(t.fees)}`,
            }))
          : []),
      ],
      summaryNote:
        total > lines.length
          ? `The first ${lines.length.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} transactions are listed. The summary covers all of them.`
          : undefined,
      runningHeader: `Yallahsell Wallet · ${period}`,
      sections: [
        {
          heading: 'Transactions',
          zebra: true,
          columns: [
            { header: 'Date', width: 72 },
            { header: 'Merchant', width: 92 },
            { header: 'Label', width: '*' },
            { header: 'COD', width: 74, align: 'right' },
            { header: 'Fees', width: 70, align: 'right' },
            { header: 'Status', width: 44 },
          ],
          rows: lines.map((l) => {
            const cur = l.currencyCode ?? 'USD';
            const back =
              l.orderStatus === 'returned' || l.orderStatus === 'refunded';
            return [
              dateTime(new Date(l.createdAt)),
              l.userLabel,
              back ? `${l.label} (${l.orderStatus})` : l.label,
              l.codAmount === null ? '' : `${money(l.codAmount)} ${cur}`,
              l.feesTotal === null ? '' : `${money(l.feesTotal)} ${cur}`,
              l.status,
            ];
          }),
        },
      ],
    });
  }
}

const money = (v: string): string =>
  Number(v).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const cardText = (c: CompanyWalletCardModel): string =>
  c.currency === 'USD'
    ? `$${money(c.base)}`
    : `${money(c.amount)} ${c.currency}  ($${money(c.base)})`;

const monthOf = (d: Date): string =>
  new Date(d).toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

function dateTime(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
