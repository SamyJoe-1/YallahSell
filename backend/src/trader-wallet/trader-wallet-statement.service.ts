import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma, type TraderWalletTxn } from '../prisma/catalog/generated';
import { DatePreset } from '../admin/admin.args';
import { describeWindow, resolveDateWindow } from '../admin/admin.util';
import { AdminExportService } from '../admin/admin.export.service';
import type { ExportJobModel } from '../admin/admin.models';
import { AppException } from '../common/errors/app.exception';
import { PdfDocumentService } from '../export/pdf-document.service';
import { traderTxnLabel, traderTxnWhere } from './trader-wallet.service';
import { detailsText } from '../wallet/manual-txn';
import type { TraderWalletTxnListArgs } from './trader-wallet.models';

const D = Prisma.Decimal;
type Dec = Prisma.Decimal;
const CHUNK = 2_000;
/** A longer PDF is one nobody reads; the summary still covers every movement. */
const MAX_LINES = 25_000;

export interface TraderStatement {
  opening: Dec;
  credits: Dec;
  debits: Dec;
  closing: Dec;
  lineCount: number;
  filtered: boolean;
  lines: { txn: TraderWalletTxn; balance: Dec }[];
}

/**
 * Trader wallet statement (140): opening balance, every approved movement and the
 * closing balance, as a background PDF job like every export. USD is the running
 * figure because one trader is often paid in several currencies; each line also
 * prints its own currency.
 */
@Injectable()
export class TraderWalletStatementService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly jobs: AdminExportService,
    private readonly pdf: PdfDocumentService,
  ) {}

  async start(
    args: TraderWalletTxnListArgs,
    actorId: bigint,
  ): Promise<ExportJobModel> {
    const trader = await this.db.trader.findUnique({
      where: { id: args.traderId },
      select: { name: true, code: true },
    });
    if (!trader) throw AppException.notFound('That trader does not exist.');
    const window = describeWindow(
      resolveDateWindow(
        args.datePreset ?? DatePreset.all,
        args.dateFrom,
        args.dateTo,
      ),
    );
    return this.jobs.startCustom(
      {
        ownerId: actorId,
        filename: `trader-statement-${trader.code}-${new Date().toISOString().slice(0, 10)}.pdf`,
        windowLabel: window,
        ext: 'pdf',
      },
      async (progress) =>
        this.render(
          `${trader.name} (${trader.code})`,
          // The PDF font has no arrow glyph.
          window.replace(' → ', ' to '),
          await this.compute(args, progress),
        ),
    );
  }

  async compute(
    args: TraderWalletTxnListArgs,
    progress: (done: number, total: number) => Promise<void> = async () => {},
  ): Promise<TraderStatement> {
    const { traderId } = args;
    const win = resolveDateWindow(
      args.datePreset ?? DatePreset.all,
      args.dateFrom,
      args.dateTo,
    );
    const total = async (
      where: Prisma.TraderWalletTxnWhereInput,
    ): Promise<Dec> => {
      const r = await this.db.traderWalletTxn.aggregate({
        where,
        _sum: { grossBase: true },
      });
      return r._sum.grossBase ?? new D(0);
    };
    // Only approved rows ever move the balance, whatever status is on screen.
    const inPeriod: Prisma.TraderWalletTxnWhereInput = {
      traderId,
      status: 'approved',
      ...(win.gte || win.lt
        ? {
            createdAt: {
              ...(win.gte ? { gte: win.gte } : {}),
              ...(win.lt ? { lt: win.lt } : {}),
            },
          }
        : {}),
    };
    const matching: Prisma.TraderWalletTxnWhereInput = {
      AND: [traderTxnWhere(args), { status: 'approved' }],
    };
    const [opening, net, credits, debits, lineCount, periodCount] =
      await Promise.all([
        win.gte
          ? total({ traderId, status: 'approved', createdAt: { lt: win.gte } })
          : new D(0),
        total(inPeriod),
        total({ AND: [matching, { grossBase: { gt: 0 } }] }),
        total({ AND: [matching, { grossBase: { lt: 0 } }] }),
        this.db.traderWalletTxn.count({ where: matching }),
        this.db.traderWalletTxn.count({ where: inPeriod }),
      ]);
    const filtered = lineCount !== periodCount;

    // The whole period is read in order, so the balance beside each listed line
    // is the wallet's real one; then only the lines the filters match are kept.
    const keep = filtered
      ? new Set(
          (
            await this.db.traderWalletTxn.findMany({
              where: matching,
              select: { id: true },
              orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
              take: MAX_LINES,
            })
          ).map((r) => r.id),
        )
      : null;
    const lines: TraderStatement['lines'] = [];
    const wanted = Math.min(lineCount, MAX_LINES);
    let balance = opening;
    let scanned = 0;
    let after: { createdAt: Date; id: bigint } | null = null;
    while (lines.length < wanted) {
      const page: TraderWalletTxn[] = await this.db.traderWalletTxn.findMany({
        where: {
          AND: [
            inPeriod,
            after
              ? {
                  OR: [
                    { createdAt: { gt: after.createdAt } },
                    { createdAt: after.createdAt, id: { gt: after.id } },
                  ],
                }
              : {},
          ],
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: CHUNK,
      });
      if (page.length === 0) break;
      for (const txn of page) {
        balance = balance.add(txn.grossBase);
        if (lines.length < wanted && (!keep || keep.has(txn.id))) {
          lines.push({ txn, balance });
        }
      }
      scanned += page.length;
      await progress(scanned, periodCount);
      const tail = page[page.length - 1];
      after = { createdAt: tail.createdAt, id: tail.id };
    }
    return {
      opening,
      credits,
      debits,
      closing: opening.add(net),
      lineCount,
      filtered,
      lines,
    };
  }

  private render(
    trader: string,
    period: string,
    s: TraderStatement,
  ): Promise<Buffer> {
    const notes: string[] = [];
    if (s.filtered) {
      notes.push(
        'Opening and closing are the full balances of the period; the filters narrow the listed movements only.',
      );
    }
    if (s.lineCount > s.lines.length) {
      notes.push(
        `${s.lineCount} movements match; the first ${s.lines.length} are listed.`,
      );
    }
    return this.pdf.render({
      title: 'Trader Wallet Statement',
      meta: [
        `Trader: ${trader}`,
        `Period: ${period}`,
        'Currency: USD. Each movement also shows its own currency.',
        `Generated: ${dateTime(new Date())}`,
      ],
      summary: [
        { label: 'Opening balance', value: usd(s.opening), strong: true },
        { label: 'Credits', value: usd(s.credits) },
        { label: 'Debits', value: usd(s.debits) },
        { label: 'Closing balance', value: usd(s.closing), strong: true },
      ],
      summaryNote: notes.length ? notes.join(' ') : undefined,
      runningHeader: `Trader Wallet Statement · ${trader} · ${period}`,
      sections: [
        {
          heading: 'Movements',
          zebra: true,
          columns: [
            { header: 'Date', width: 62 },
            { header: 'Description', width: '*' },
            { header: 'Pieces', width: 36, align: 'right' },
            { header: 'Amount', width: 80, align: 'right' },
            { header: 'Debit (USD)', width: 62, align: 'right' },
            { header: 'Credit (USD)', width: 62, align: 'right' },
            { header: 'Balance (USD)', width: 68, align: 'right' },
          ],
          rows: s.lines.map(({ txn, balance }) => {
            const out = txn.grossBase.isNegative();
            return [
              dateTime(txn.createdAt),
              [traderTxnLabel(txn), detailsText(txn.details)]
                .filter(Boolean)
                .join(' · '),
              txn.qty === 0 ? '' : String(txn.qty),
              `${figure(txn.grossSrc)} ${txn.currencyCode}`,
              out ? usd(txn.grossBase.abs()) : '',
              out ? '' : usd(txn.grossBase),
              usd(balance),
            ];
          }),
        },
      ],
    });
  }
}

const figure = (v: Dec): string =>
  Number(v.toFixed(2)).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const usd = (v: Dec): string =>
  v.isNegative() ? `-$${figure(v.abs())}` : `$${figure(v)}`;
const dateTime = (d: Date): string => {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
