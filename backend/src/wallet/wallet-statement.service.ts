import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { AppException } from '../common/errors/app.exception';
import { DatePreset } from '../admin/admin.args';
import { describeWindow, resolveDateWindow } from '../admin/admin.util';
import { AdminExportService } from '../admin/admin.export.service';
import type { ExportJobModel } from '../admin/admin.models';
import {
  PdfDocumentService,
  type PdfSummaryLine,
} from '../export/pdf-document.service';
import type { WalletViewer } from './wallet.service';
import { isManualKind, manualLabel } from './manual-txn';
import {
  WalletDocTypeGql,
  WalletTxnKindGql,
  WalletTxnStatusGql,
  type WalletTxnListArgs,
} from './wallet.models';

/**
 * The wallet table's filters, applied to the statement's movement lines. The
 * opening / closing balances are NOT filtered — they are the wallet's real
 * balances at the period edges; a filter narrows which movements are listed.
 */
/** A statement's figures in the merchant's own currency (079). */
export interface LocalView {
  currency: string;
  opening: Prisma.Decimal;
  closing: Prisma.Decimal;
  credits: Prisma.Decimal;
  debits: Prisma.Decimal;
}

export interface StatementFilter {
  where: Prisma.WalletJournalWhereInput;
  /** Applied per page against `orders` (the journal has no country column). */
  countryIds: number[];
  /** Human-readable, printed on the statement. */
  labels: string[];
}

const D = Prisma.Decimal;
const ZERO = new D(0);

type JournalRow = Prisma.WalletJournalGetPayload<Record<string, never>>;

/**
 * Wallet statement (078) — an accountant's view of ONE wallet's available
 * balance over a period: opening balance, every movement, closing balance, and
 * the check that they add up. Built as an A4 PDF in a background job (same
 * runner, progress and one-shot download as every export).
 *
 * BIG DATA (doctrine §5 — "a marketer with millions of orders over 5 years")
 *   opening / closing  ONE descending seek each on idx_wj_user_time
 *                      ("last row before T") — constant cost, any history size.
 *   period totals      SUM over the period's index range, in the database.
 *   lines              keyset (created_at, id) pages of CHUNK — never OFFSET,
 *                      never the whole period in one query.
 *   The listed lines are capped at MAX_LINES (a PDF of more is thousands of
 *   pages nobody reads); the summary — opening, totals, closing — is exact
 *   regardless, because it never depends on the listed lines.
 *
 * Every figure is USD, the unit the wallet is kept in. Each line also shows the
 * same movement in its order's own currency, for reference.
 */
@Injectable()
export class WalletStatementService {
  private readonly logger = new Logger(WalletStatementService.name);
  private static readonly CHUNK = 2_000;
  private static readonly MAX_LINES = 25_000;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly jobs: AdminExportService,
    private readonly pdf: PdfDocumentService,
  ) {}

  /**
   * `args` is the wallet table's OWN list args — the exact filters on screen
   * (date window, order ids, type, kind, status, currency, amount range,
   * countries). The statement prints what the table shows.
   */
  async start(
    viewer: WalletViewer,
    args: WalletTxnListArgs,
  ): Promise<ExportJobModel> {
    // Scope: a merchant only ever gets his own wallet; staff with
    // `wallet.viewAll` may name one. Same rule as the grid.
    let userId = viewer.id;
    if (args.userId) {
      let want: bigint;
      try {
        want = BigInt(args.userId);
      } catch {
        throw AppException.validation('Bad user id.');
      }
      if (viewer.canViewAll) userId = want;
      else if (viewer.agencyIds?.some((i) => i === want)) userId = want; // 127 — agency member
    }
    const window = resolveDateWindow(
      args.datePreset ?? DatePreset.all,
      args.dateFrom ?? undefined,
      args.dateTo ?? undefined,
    );
    const stamp = new Date().toISOString().slice(0, 10);
    return this.jobs.startCustom(
      {
        ownerId: viewer.id,
        filename: `wallet-statement-${userId}-${stamp}.pdf`,
        windowLabel: describeWindow(window),
        ext: 'pdf',
      },
      (progress) =>
        this.build(userId, window, viewer.id, progress, statementFilter(args)),
    );
  }

  /** The whole statement. Exported for tests. */
  async build(
    userId: bigint,
    window: { gte?: Date; lt?: Date },
    generatedBy: bigint,
    progress: (done: number, total: number) => Promise<void>,
    filter: StatementFilter | null = null,
  ): Promise<Buffer> {
    const data = await this.compute(userId, window, progress, filter);
    const [owner, by] = await Promise.all([
      this.userLabel(userId),
      this.userLabel(generatedBy),
    ]);

    // Local currency when the whole period is in one (owner's rule), with the
    // USD figure beside it; otherwise USD.
    const loc = data.local;
    const L = loc?.currency ?? 'USD';
    const inL = (v: Prisma.Decimal): string => `${money(v)} ${L}`;
    const cur = (v: Prisma.Decimal): string => usd(v);
    const pair = (
      lv: Prisma.Decimal | undefined,
      uv: Prisma.Decimal,
    ): string => (loc && lv ? `${inL(lv)}  (${usd(uv)})` : usd(uv));
    // The PDF's Roboto has no "→" glyph — spell the period out.
    const period = describeWindow(window).replace(' → ', ' to ');
    const summary: PdfSummaryLine[] = [
      {
        label: `Opening balance${data.periodStart ? ` (${dateTime(data.periodStart)})` : ''}`,
        value: data.opening == null ? 'n/a' : pair(loc?.opening, data.opening),
        strong: true,
      },
      {
        label: `${data.filtered ? 'Filtered credits' : 'Credits'} (${data.creditCount} movements)`,
        value: pair(loc?.credits, data.credits),
      },
      {
        label: `${data.filtered ? 'Filtered debits' : 'Debits'} (${data.debitCount} movements)`,
        value: pair(loc?.debits, data.debits),
      },
      {
        label: data.filtered ? 'Net of the listed movements' : 'Net movement',
        value: pair(
          loc?.credits.add(loc.debits),
          data.credits.add(data.debits),
        ),
      },
      {
        label: `Closing balance${data.periodEnd ? ` (${dateTime(data.periodEnd)})` : ''}`,
        value: data.closing == null ? 'n/a' : pair(loc?.closing, data.closing),
        strong: true,
      },
      {
        label: 'Check: opening + net movement = closing',
        value: data.filtered
          ? 'n/a (filtered: only some movements are listed)'
          : data.opening == null
            ? 'n/a (period before records begin)'
            : data.reconciled
              ? 'Reconciled'
              : 'MISMATCH — contact support',
      },
    ];

    const notes: string[] = [];
    if (data.recordsStart) {
      notes.push(
        `Records for this wallet begin ${dateTime(data.recordsStart)}` +
          (data.broughtForward != null
            ? ` with a balance brought forward of ${cur(data.broughtForward)}` +
              (data.broughtForwardNote?.includes('converted at')
                ? ` — ${data.broughtForwardNote.replace('Balance brought forward ', '').replace(/^\(|\)$/g, '')}.`
                : '.')
            : '.'),
      );
    } else {
      notes.push('This wallet has no balance movements yet.');
    }
    if (data.filtered) {
      notes.push(
        'Opening and closing are the wallet’s full balances; the filters above narrow the listed movements only.',
      );
    }
    if (data.truncated) {
      notes.push(
        `This period has ${data.lineCount.toLocaleString('en-US')} movements; the first ` +
          `${WalletStatementService.MAX_LINES.toLocaleString('en-US')} are listed. The summary above covers ALL of them. ` +
          'Narrow the period to list the rest.',
      );
    }

    return this.pdf.render({
      title: 'Wallet Statement',
      meta: [
        `Merchant: ${owner}`,
        `Period: ${period}`,
        ...(filter && filter.labels.length > 0
          ? [`Filters: ${filter.labels.join(' · ')}`]
          : []),
        loc
          ? `Currency: ${L} — every movement in this period is in ${L}. The USD figure (the wallet's ledger currency) is shown beside each one.`
          : 'Currency: USD (the wallet’s ledger currency). Local amounts are shown per line for reference.',
        `Generated: ${dateTime(new Date())} by ${by}`,
      ],
      summary,
      summaryNote: notes.join(' '),
      runningHeader: `Wallet Statement · ${owner} · ${period}`,
      sections: [
        {
          heading: 'Movements',
          note: 'Debits reduce the available balance; credits increase it. Balance is the available balance after each movement.',
          zebra: true,
          columns: [
            { header: 'Date', width: 62 },
            { header: 'Description', width: '*' },
            { header: 'Order', width: 38, align: 'right' },
            { header: `Debit (${L})`, width: 58, align: 'right' },
            { header: `Credit (${L})`, width: 58, align: 'right' },
            { header: `Balance (${L})`, width: 68, align: 'right' },
            { header: loc ? 'USD' : 'Local amount', width: 56, align: 'right' },
          ],
          rows: data.lines.map((l) =>
            loc
              ? [
                  dateTime(l.createdAt),
                  describe(l),
                  l.orderId != null ? String(l.orderId) : '',
                  l.deltaBase.isNegative()
                    ? inL((l.deltaSrc ?? ZERO).abs())
                    : '',
                  l.deltaBase.isNegative() ? '' : inL(l.deltaSrc ?? ZERO),
                  inL(l.balanceAfterSrc ?? ZERO),
                  usd(l.deltaBase),
                ]
              : [
                  dateTime(l.createdAt),
                  describe(l),
                  l.orderId != null ? String(l.orderId) : '',
                  l.deltaBase.isNegative() ? usd(l.deltaBase.abs()) : '',
                  l.deltaBase.isNegative() ? '' : usd(l.deltaBase),
                  usd(l.balanceAfterBase),
                  l.deltaSrc != null &&
                  l.currencyCode &&
                  l.currencyCode !== 'USD'
                    ? `${money(l.deltaSrc)} ${l.currencyCode}`
                    : '',
                ],
          ),
          footerRow: loc
            ? [
                '',
                data.filtered ? 'Totals of listed movements' : 'Period totals',
                '',
                inL(loc.debits.abs()),
                inL(loc.credits),
                data.closing == null ? '' : inL(loc.closing),
                usd(data.credits.add(data.debits)),
              ]
            : [
                '',
                data.filtered ? 'Totals of listed movements' : 'Period totals',
                '',
                usd(data.debits.abs()),
                usd(data.credits),
                data.closing == null ? '' : usd(data.closing),
                '',
              ],
        },
      ],
    });
  }

  /**
   * The numbers. Kept apart from the PDF so tests can assert them directly.
   *
   * `opening` is null only when the period starts before this wallet's records
   * begin AND the first record is the 078 "balance brought forward" (whose
   * history before it is unknown) — then the brought-forward row itself becomes
   * the opening, and the period effectively starts there.
   */
  async compute(
    userId: bigint,
    window: { gte?: Date; lt?: Date },
    progress: (done: number, total: number) => Promise<void> = async () => {},
    filter: StatementFilter | null = null,
  ): Promise<{
    filtered: boolean;
    opening: Prisma.Decimal | null;
    closing: Prisma.Decimal | null;
    credits: Prisma.Decimal;
    debits: Prisma.Decimal;
    creditCount: number;
    debitCount: number;
    lineCount: number;
    lines: JournalRow[];
    truncated: boolean;
    reconciled: boolean;
    recordsStart: Date | null;
    broughtForward: Prisma.Decimal | null;
    periodStart: Date | null;
    periodEnd: Date | null;
    /** The same figures in the merchant's own currency, when the period is single-currency. */
    local: LocalView | null;
    broughtForwardNote: string | null;
  }> {
    const inWindow: Prisma.WalletJournalWhereInput = {
      userId,
      ...(window.gte || window.lt
        ? {
            createdAt: {
              ...(window.gte ? { gte: window.gte } : {}),
              ...(window.lt ? { lt: window.lt } : {}),
            },
          }
        : {}),
    };
    // Movements = every row except the 078 "brought forward" marker, narrowed
    // by the table's filters when there are any.
    const filtered =
      !!filter &&
      (Object.keys(filter.where).length > 0 || filter.countryIds.length > 0);
    const movements: Prisma.WalletJournalWhereInput = {
      ...inWindow,
      AND: [{ event: { not: 'opening' } }, ...(filter ? [filter.where] : [])],
    };
    // Country lives on `orders`, not the journal: those statements are summed
    // while streaming the lines (keyset pages, one bounded orders lookup per
    // page) instead of by an SQL aggregate.
    const byCountry = !!filter && filter.countryIds.length > 0;

    const [first, prior, last, credit, debit, lineCount] = await Promise.all([
      this.db.walletJournal.findFirst({
        where: { userId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      window.gte
        ? this.db.walletJournal.findFirst({
            where: { userId, createdAt: { lt: window.gte } },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          })
        : Promise.resolve(null),
      this.db.walletJournal.findFirst({
        where: {
          userId,
          ...(window.lt ? { createdAt: { lt: window.lt } } : {}),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.db.walletJournal.aggregate({
        where: { ...movements, deltaBase: { gt: 0 } },
        _sum: { deltaBase: true, deltaSrc: true },
        _count: { _all: true },
      }),
      this.db.walletJournal.aggregate({
        where: { ...movements, deltaBase: { lt: 0 } },
        _sum: { deltaBase: true, deltaSrc: true },
        _count: { _all: true },
      }),
      this.db.walletJournal.count({ where: movements }),
    ]);

    const broughtForward =
      first?.event === 'opening' ? first.balanceAfterBase : null;

    // A period that ends before this wallet's records begin (the 078
    // brought-forward line) has no knowable balance at all.
    const beforeRecords = first?.event === 'opening' && !last;

    // Opening: the balance at the period start.
    let opening: Prisma.Decimal | null;
    if (beforeRecords) {
      opening = null;
    } else if (prior) {
      opening = prior.balanceAfterBase;
    } else if (!first) {
      opening = ZERO; // no history at all
    } else if (first.event === 'opening') {
      // The period starts at or before where records begin: what came before
      // the brought-forward line is unknown, so the period opens ON it.
      opening = first.balanceAfterBase;
    } else {
      opening = ZERO; // a wallet born after 078: it started at zero
    }

    // Closing: the balance at the period end (or now). With no row up to then,
    // the wallet had not started — zero.
    const closing = beforeRecords ? null : (last?.balanceAfterBase ?? ZERO);
    const credits = credit._sum.deltaBase ?? ZERO;
    const debits = debit._sum.deltaBase ?? ZERO;
    const reconciled = filtered
      ? true
      : opening == null || closing == null
        ? lineCount === 0
        : opening.add(credits).add(debits).sub(closing).abs().lt(0.005);
    if (!reconciled) {
      // Never expected: the journal is written in the balance's own
      // transaction. Loud, because a statement that does not add up is the one
      // thing an accountant must never be handed silently.
      this.logger.error(
        `wallet statement for user ${userId} does not reconcile: opening=${String(opening)} credits=${credits.toString()} debits=${debits.toString()} closing=${String(closing)}`,
      );
    }

    // Local currency (079, owner's rule): print in the merchant's own currency
    // when EVERY balance figure the statement touches carries the local chain in
    // one currency — the opening basis, every row in the period, the closing
    // row. Otherwise (a multi-currency wallet) the statement stays in USD.
    let localCur: string | null = null;
    let localOpening: Prisma.Decimal = ZERO;
    const L = last?.currencyCode ?? null;
    if (
      !beforeRecords &&
      last &&
      L &&
      L !== 'USD' &&
      last.balanceAfterSrc != null
    ) {
      const basis = prior ?? (first?.event === 'opening' ? first : null);
      const basisOk =
        !basis ||
        (basis.balanceAfterSrc != null &&
          (basis.currencyCode === L || basis.balanceAfterSrc.isZero()));
      const broken = basisOk
        ? await this.db.walletJournal.count({
            where: {
              ...inWindow,
              OR: [
                { currencyCode: { not: L } },
                { currencyCode: null },
                { balanceAfterSrc: null },
              ],
            },
          })
        : 1;
      if (broken === 0) {
        localCur = L;
        localOpening = basis?.balanceAfterSrc ?? ZERO;
      }
    }

    // Lines: keyset pages in (created_at, id) order. With a country filter the
    // totals are accumulated here too (see `byCountry`).
    let credits2 = credits;
    let debits2 = debits;
    let creditsSrc = credit._sum.deltaSrc ?? ZERO;
    let debitsSrc = debit._sum.deltaSrc ?? ZERO;
    let creditCount = credit._count._all;
    let debitCount = debit._count._all;
    let matched = lineCount;
    if (byCountry) {
      credits2 = ZERO;
      debits2 = ZERO;
      creditsSrc = ZERO;
      debitsSrc = ZERO;
      creditCount = 0;
      debitCount = 0;
      matched = 0;
    }
    const cap = WalletStatementService.MAX_LINES;
    const total = byCountry ? lineCount : Math.min(lineCount, cap);
    const lines: JournalRow[] = [];
    let scanned = 0;
    let after: { createdAt: Date; id: bigint } | null = null;
    await progress(0, total);
    for (;;) {
      if (!byCountry && lines.length >= total) break;
      const page: JournalRow[] = await this.db.walletJournal.findMany({
        where: {
          ...movements,
          ...(after
            ? {
                OR: [
                  { createdAt: { gt: after.createdAt } },
                  { createdAt: after.createdAt, id: { gt: after.id } },
                ],
              }
            : {}),
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: byCountry
          ? WalletStatementService.CHUNK
          : Math.min(WalletStatementService.CHUNK, total - lines.length),
      });
      if (page.length === 0) break;
      scanned += page.length;
      const tail = page[page.length - 1];
      after = { createdAt: tail.createdAt, id: tail.id };

      let keep = page;
      if (byCountry) {
        const ids = [
          ...new Set(
            page.map((l) => l.orderId).filter((x): x is bigint => x != null),
          ),
        ];
        const inCountry = ids.length
          ? new Set(
              (
                await this.db.order.findMany({
                  where: {
                    id: { in: ids },
                    countryId: { in: filter.countryIds },
                  },
                  select: { id: true },
                })
              ).map((o) => o.id.toString()),
            )
          : new Set<string>();
        keep = page.filter(
          (l) => l.orderId != null && inCountry.has(l.orderId.toString()),
        );
        for (const l of keep) {
          matched += 1;
          if (l.deltaBase.isNegative()) {
            debits2 = debits2.add(l.deltaBase);
            debitsSrc = debitsSrc.add(l.deltaSrc ?? ZERO);
            debitCount += 1;
          } else {
            credits2 = credits2.add(l.deltaBase);
            creditsSrc = creditsSrc.add(l.deltaSrc ?? ZERO);
            creditCount += 1;
          }
        }
      }
      for (const l of keep) {
        if (lines.length < cap) lines.push(l);
      }
      await progress(byCountry ? scanned : lines.length, total);
    }

    return {
      filtered,
      opening,
      closing,
      credits: credits2,
      debits: debits2,
      creditCount,
      debitCount,
      lineCount: matched,
      lines,
      truncated: matched > lines.length,
      reconciled,
      recordsStart: first?.createdAt ?? null,
      broughtForward,
      periodStart: window.gte ?? null,
      periodEnd: window.lt ? new Date(window.lt.getTime() - 1) : null,
      local: localCur
        ? {
            currency: localCur,
            opening: localOpening,
            closing: last?.balanceAfterSrc ?? ZERO,
            credits: creditsSrc,
            debits: debitsSrc,
          }
        : null,
      broughtForwardNote: first?.event === 'opening' ? first.note : null,
    };
  }

  private async userLabel(id: bigint): Promise<string> {
    const u = await this.db.users.findUnique({
      where: { id },
      select: { id: true, username: true },
    });
    return u ? `#${u.id} ${u.username}` : `#${id}`;
  }
}

/**
 * The wallet table's filters → journal line filters. Same semantics as the
 * grid (WalletService.buildWhere): an order reference matches the order id; the
 * document type IS the sign (payout +, invoice −); the amount range is on the
 * signed USD amount. Status: only APPROVED rows ever move the available balance,
 * so filtering on pending / rejected lists nothing.
 */
export function statementFilter(args: WalletTxnListArgs): StatementFilter {
  const and: Prisma.WalletJournalWhereInput[] = [];
  const labels: string[] = [];

  const ref = (args.orderRef ?? args.search)?.trim();
  if (ref) {
    and.push({ orderId: /^\d{1,15}$/.test(ref) ? BigInt(ref) : BigInt(0) });
    labels.push(`Order #${ref}`);
  }
  if (args.orderIds?.length) {
    const ids = args.orderIds
      .map((x) => x.trim())
      .filter((x) => /^\d{1,15}$/.test(x))
      .map((x) => BigInt(x));
    and.push({ orderId: { in: ids.length ? ids : [BigInt(0)] } });
    labels.push(`Orders ${args.orderIds.join(', ')}`);
  }
  if (args.kind) {
    const events: Record<string, string[]> = {
      [WalletTxnKindGql.order]: [
        'order_settled',
        'order_reversed',
        'order_refunded',
        'status_change',
      ],
      [WalletTxnKindGql.payout]: ['withdrawal', 'invoice_payment'],
      [WalletTxnKindGql.adjustment]: ['reset', 'adjustment'],
      [WalletTxnKindGql.store_fee]: ['store_fee'],
      [WalletTxnKindGql.agency_fee]: [
        'order_settled',
        'order_reversed',
        'order_refunded',
      ],
      [WalletTxnKindGql.compensate]: ['compensate'],
      [WalletTxnKindGql.deduct]: ['deduct'],
    };
    and.push({ event: { in: events[args.kind] ?? [] } });
    labels.push(`Kind: ${args.kind}`);
  }
  if (args.category && isManualKind(args.category)) {
    and.push({ event: args.category });
    labels.push(`Type: ${manualLabel(args.category)}`);
  }
  if (args.status) {
    if (args.status !== WalletTxnStatusGql.approved) {
      and.push({ id: BigInt(0) }); // never moved the balance → nothing to list
    }
    labels.push(`Status: ${args.status}`);
  }
  const amount: Prisma.DecimalFilter = {};
  if (args.minAmount) amount.gte = new Prisma.Decimal(args.minAmount);
  if (args.maxAmount) amount.lte = new Prisma.Decimal(args.maxAmount);
  if (args.docType === WalletDocTypeGql.payout)
    amount.gt = new Prisma.Decimal(0);
  if (args.docType === WalletDocTypeGql.invoice)
    amount.lt = new Prisma.Decimal(0);
  if (Object.keys(amount).length > 0) and.push({ deltaBase: amount });
  if (args.docType) labels.push(`Type: ${args.docType}`);
  if (args.minAmount || args.maxAmount) {
    labels.push(
      `Amount ${args.minAmount ?? '…'} to ${args.maxAmount ?? '…'} USD`,
    );
  }
  if (args.currencyCode) {
    and.push({ currencyCode: args.currencyCode.toUpperCase() });
    labels.push(`Currency: ${args.currencyCode.toUpperCase()}`);
  }
  const countryIds = args.countryIds ?? [];
  if (countryIds.length)
    labels.push(`Countries: ${countryIds.length} selected`);

  return { where: and.length ? { AND: and } : {}, countryIds, labels };
}

/** One movement in words — the same vocabulary as the wallet grid. */
export function describe(l: {
  event: string;
  orderId: bigint | null;
  note: string | null;
}): string {
  const order = l.orderId != null ? `order #${l.orderId}` : 'order';
  switch (l.event) {
    case 'order_settled':
      return `Settlement of ${order}`;
    case 'order_reversed':
      return `Reversal of ${order} (reset)`;
    case 'order_refunded':
      return `Refunded ${order}`;
    case 'status_change':
      return `Status of ${order}: ${l.note ?? 'changed'}`;
    case 'store_fee':
      return l.note ?? 'Store fee';
    case 'withdrawal':
      return 'Withdrawn Request';
    case 'invoice_payment':
      return 'Invoice Payment';
    case 'reset':
      return 'Wallet reset';
    case 'opening':
      return 'Balance brought forward';
    case 'compensate':
    case 'deduct':
      return [manualLabel(l.event), l.note].filter(Boolean).join(' · ');
    default:
      return l.note ?? 'Adjustment';
  }
}

/** $1,234.56 / -$1,234.56 — every USD figure carries its symbol. */
export function usd(v: Prisma.Decimal): string {
  return v.isNegative() ? `-$${money(v.abs())}` : `$${money(v)}`;
}

/** 1,234.56 / -1,234.56 — an accountant's number. */
export function money(v: Prisma.Decimal): string {
  const n = Number(v.toFixed(2));
  return n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function dateTime(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
