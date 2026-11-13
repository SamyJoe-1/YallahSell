import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import {
  PdfDocumentService,
  type PdfSection,
} from '../export/pdf-document.service';
import { ExportJobModel } from '../admin/admin.models';
import { ReportFilterInput } from '../reports/reports.models';
import { liftLabel } from '../reports/lift';
import { InsightsService } from './insights.service';
import { InsightsPayloadModel } from './insights.models';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface JobState {
  id: string;
  ownerId: string;
  status: 'ready' | 'failed';
  filename: string;
  windowLabel: string;
  error?: string;
}

/**
 * Insights -> the real PDF export.
 *
 * The same service object as `ReportsExportService`, for the same reason: a
 * report PDF is a document built from the payload the page renders, not a
 * screenshot of the page. Dense tables, every figure, every row — the charts
 * are the screen's job.
 *
 * Generation is synchronous inside `start()` (the payload is one bounded object
 * — a few hundred buckets, 50 agents, 168 heat-map cells), so the job is
 * `ready` the moment the mutation returns. The Redis-backed registry exists
 * only so the download is a one-shot authenticated GET rather than base64
 * inside a GraphQL string.
 */
@Injectable()
export class InsightsExportService {
  private readonly logger = new Logger(InsightsExportService.name);
  private static readonly NS = 'insexp';
  private static readonly TTL_SEC = 1800;
  private readonly dir = join(process.cwd(), 'storage', 'exports');

  /**
   * In-process mirror of the job registry. Redis is the real store (so a poll
   * or a download can land on any pod); this is the single-node fallback with
   * Redis down — the file is already local to this process. Same TTL.
   */
  private readonly local = new Map<string, { state: JobState; at: number }>();

  constructor(
    private readonly insights: InsightsService,
    private readonly pdf: PdfDocumentService,
    private readonly cache: CacheService,
  ) {}

  private key(id: string): string {
    return `${InsightsExportService.NS}:job:${id}`;
  }

  private async putState(state: JobState): Promise<void> {
    this.local.set(state.id, { state, at: Date.now() });
    await this.cache.set(this.key(state.id), state, InsightsExportService.TTL_SEC);
  }

  private async getState(id: string): Promise<JobState | null> {
    const hit = await this.cache.get<JobState>(this.key(id));
    if (hit) return hit;
    const local = this.local.get(id);
    if (!local) return null;
    if (Date.now() - local.at > InsightsExportService.TTL_SEC * 1000) {
      this.local.delete(id);
      return null;
    }
    return local.state;
  }

  async start(
    ownerId: bigint,
    filter: ReportFilterInput,
    viewNames = false,
  ): Promise<ExportJobModel> {
    const id = randomUUID();
    const scope =
      filter.countryIds && filter.countryIds.length
        ? filter.countryIds.slice(0, 4).join('-')
        : 'all';
    const filename = `Insights_${filter.from}_${filter.to}_${scope}.pdf`;
    const windowLabel = `${filter.from} -> ${filter.to}`;

    try {
      const payload = await this.insights.insights(filter, viewNames);
      const buf = await this.pdf.render({
        title: 'YallahSell — Insights & performance',
        meta: this.metaLines(filter, payload),
        sections: this.sections(payload),
      });
      await mkdir(this.dir, { recursive: true });
      await writeFile(join(this.dir, `${id}.pdf`), buf);
      const state: JobState = {
        id,
        ownerId: String(ownerId),
        status: 'ready',
        filename,
        windowLabel,
      };
      await this.putState(state);
      return this.toModel(state);
    } catch (e) {
      this.logger.error(
        `insights export ${id} failed: ${e instanceof Error ? e.stack : String(e)}`,
      );
      const state: JobState = {
        id,
        ownerId: String(ownerId),
        status: 'failed',
        filename,
        windowLabel,
        error: 'The insights PDF could not be generated. Please try again.',
      };
      await this.putState(state);
      return this.toModel(state);
    }
  }

  async job(id: string, ownerId: bigint): Promise<ExportJobModel> {
    const state = await this.getState(id);
    if (!state) throw AppException.notFound('Export job not found or expired.');
    if (state.ownerId !== String(ownerId)) throw AppException.forbidden();
    return this.toModel(state);
  }

  /** Read the finished file once, then delete it. */
  async take(
    id: string,
    ownerId: bigint,
  ): Promise<{ buf: Buffer; filename: string }> {
    const state = await this.getState(id);
    if (!state) throw AppException.notFound('Export job not found or expired.');
    if (state.ownerId !== String(ownerId)) throw AppException.forbidden();
    if (state.status !== 'ready') {
      throw AppException.validation('Export is not ready.');
    }
    const buf = await readFile(join(this.dir, `${id}.pdf`));
    void unlink(join(this.dir, `${id}.pdf`)).catch(() => undefined);
    return { buf, filename: state.filename };
  }

  // -- document shape -------------------------------------------------------

  private metaLines(
    filter: ReportFilterInput,
    p: InsightsPayloadModel,
  ): string[] {
    return [
      `Window: ${filter.from} to ${filter.to}  ·  date type: ${filter.dateField}  ·  grain: ${p.grain}`,
      `Markets: ${filter.countryIds && filter.countryIds.length ? filter.countryIds.join(', ') : 'All'}` +
        `${filter.merchantId ? `  ·  merchant #${filter.merchantId}` : ''}` +
        `${filter.productId ? `  ·  product #${filter.productId}` : ''}` +
        `${filter.agentId ? `  ·  agent #${filter.agentId}` : ''}`,
      `Currency: ${p.displayCurrencySymbol} (${p.displayCurrency})${p.converted ? ' (converted from mixed local currencies)' : ''}`,
      'Delivery/return rate: orders that reached wfd/dip/delivered/returned. Confirmation rate: orders except duplicated/pending, excluding logistic-type. Times are UTC.',
      `Generated: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`,
    ];
  }

  private sections(p: InsightsPayloadModel): PdfSection[] {
    const cur = p.displayCurrency;
    const rate = (n: number): string => `${(n * 100).toFixed(1)}%`;
    const s = p.summary;
    // Same previous-window comparison the card chips show on the page.
    const chg = (c: number, pv: number): string =>
      pv === 0 ? '—' : `${c >= pv ? '+' : ''}${(((c - pv) / Math.abs(pv)) * 100).toFixed(1)}%`;

    return [
      {
        heading: 'Headline',
        columns: [
          { header: 'Metric', width: '*' },
          { header: 'Value', align: 'right', width: 90 },
          { header: 'Previous', align: 'right', width: 80 },
          { header: 'Change', align: 'right', width: 60 },
          { header: 'Basis', width: 180 },
        ],
        rows: [
          s.myProductsCount != null
            ? ['Products (your product list)', s.myProductsCount, '', '', 'distinct products from your own list']
            : ['Marketplace products', s.marketplaceProducts, '', '', `of ${s.productsTotal} products on file`],
          [
            'Delivery rate',
            rate(s.deliveryRate),
            rate(s.deliveryRatePrev),
            chg(s.deliveryRate, s.deliveryRatePrev),
            `${s.delivered} delivered of ${s.deliveryDenom} shipped (wfd/dip/delivered/returned)`,
          ],
          [
            'Return rate',
            rate(s.returnRate),
            rate(s.returnRatePrev),
            chg(s.returnRate, s.returnRatePrev),
            `${s.returned} returned of ${s.deliveryDenom} shipped (wfd/dip/delivered/returned)`,
          ],
          [
            'Contacts logged',
            s.calls,
            s.callsPrev,
            chg(s.calls, s.callsPrev),
            `phone ${s.callsPhone} · WhatsApp ${s.callsWhatsapp} · email ${s.callsEmail}`,
          ],
          [
            'Confirmation rate',
            rate(s.confirmationRate),
            '',
            '',
            `reached confirmation ÷ ${s.confirmDenom} eligible (excl. duplicated/pending/logistic)`,
          ],
          [
            'Answer rate',
            rate(s.answerRate),
            '',
            '',
            `${s.answered} answered / ${s.noAnswer} no answer (sent excluded)`,
          ],
          ['Untouched orders', s.pending, '', '', 'still pending — nobody has started'],
        ],
      },
      {
        heading: 'Status breakdown',
        note: 'Every order in the window, folded into the seven groups the operation is steered by.',
        columns: [
          { header: 'Group', width: '*' },
          { header: 'Statuses', width: 160 },
          { header: 'Orders', align: 'right' },
          { header: 'Share', align: 'right' },
        ],
        // Sub-rows (On Hold / In transit breakdown) follow their group; their
        // share is of the GROUP total, not of all orders.
        rows: p.statusGroups.flatMap((g) => [
          [g.label, g.statuses.join(', '), g.count, rate(g.share)],
          ...g.children.map((c) => [
            `   • ${c.label} (of ${g.label})`,
            c.statuses.join(', '),
            c.count,
            rate(c.share),
          ]),
        ]),
      },
      {
        heading: 'Outcomes over time',
        columns: [
          { header: 'Bucket', width: 'auto' },
          { header: 'Orders', align: 'right' },
          { header: 'Non-pending', align: 'right' },
          { header: 'Confirmed', align: 'right' },
          { header: 'In transit', align: 'right' },
          { header: 'Delivered', align: 'right' },
          { header: 'Returned', align: 'right' },
          { header: 'Deliv. rate', align: 'right' },
          { header: 'Return rate', align: 'right' },
        ],
        rows: p.trend.map((b) => [
          b.label,
          b.orders,
          b.handled,
          b.confirmed,
          b.inTransit,
          b.delivered,
          b.returned,
          rate(b.deliveryDenom > 0 ? b.delivered / b.deliveryDenom : 0),
          rate(b.deliveryDenom > 0 ? b.returned / b.deliveryDenom : 0),
        ]),
      },
      {
        heading: 'Call-center leaderboard',
        note: 'Leads = orders assigned to the agent; Lift orders = orders with at least one up-sell or cross-sell line (yes/no per order), Up/Cross pcs = pieces sold. Calls exclude `sent` (a one-way message is not a call that went unanswered). Expected revenue is the grand total of confirmed orders (incl. wfd/dip/delivered/returned); Sales is the grand total of delivered orders.',
        columns: [
          { header: 'Agent', width: '*' },
          { header: 'Username', width: 90 },
          { header: 'Leads', align: 'right' },
          { header: 'Hold', align: 'right' },
          { header: 'Delayed', align: 'right' },
          { header: 'Lift orders', align: 'right' },
          { header: 'Up pcs', align: 'right' },
          { header: 'Cross pcs', align: 'right' },
          { header: 'Answered', align: 'right' },
          { header: 'Calls', align: 'right' },
          { header: 'Answer rate', align: 'right' },
          { header: 'Confirmed', align: 'right' },
          { header: 'Conf. denom', align: 'right' },
          { header: 'Conf. rate', align: 'right' },
          { header: 'Delivered', align: 'right' },
          { header: 'Shipped', align: 'right' },
          { header: 'Deliv. rate', align: 'right' },
          { header: `Expected revenue (${cur})`, align: 'right' },
          { header: 'Exp. lift', align: 'right' },
          { header: `Sales (${cur})`, align: 'right' },
        ],
        rows: p.agents.map((a) => [
          a.name,
          a.username,
          a.orders,
          a.hold,
          a.delayed,
          `${a.liftOrders} / ${a.orders}`,
          a.upPcs,
          a.crossPcs,
          a.answered,
          a.calls,
          rate(a.answerRate),
          a.confirmed,
          a.confirmDenom,
          rate(a.confirmRate),
          a.delivered,
          a.deliveryDenom,
          rate(a.deliveryRate),
          a.expectedRevenue,
          liftLabel(a.expectedLift, a.expectedRevenue),
          a.sales,
        ]),
      },
      {
        heading: 'Merchants leaderboard',
        note: 'Leads = orders created in the window; Hold = pending/processing/no answer. Cancellation and return rates are over leads and shipped orders respectively. Merchant names are masked without the users.viewPii grant.',
        columns: [
          { header: 'Merchant', width: '*' },
          { header: 'ID', width: 50 },
          { header: 'Leads', align: 'right' },
          { header: 'Hold', align: 'right' },
          { header: 'Delayed', align: 'right' },
          { header: 'Lift orders', align: 'right' },
          { header: 'Up pcs', align: 'right' },
          { header: 'Cross pcs', align: 'right' },
          { header: 'Confirmed', align: 'right' },
          { header: 'Conf. denom', align: 'right' },
          { header: 'Conf. rate', align: 'right' },
          { header: 'Cancelled', align: 'right' },
          { header: 'Canc. rate', align: 'right' },
          { header: 'Delivered', align: 'right' },
          { header: 'Shipped', align: 'right' },
          { header: 'Deliv. rate', align: 'right' },
          { header: 'Returned', align: 'right' },
          { header: 'Ret. rate', align: 'right' },
          { header: `Expected revenue (${cur})`, align: 'right' },
          { header: 'Exp. lift', align: 'right' },
          { header: `Sales (${cur})`, align: 'right' },
        ],
        rows: p.merchants.map((m) => [
          m.name,
          `#${m.merchantId}`,
          m.leads,
          m.hold,
          m.delayed,
          `${m.liftOrders} / ${m.leads}`,
          m.upPcs,
          m.crossPcs,
          m.confirmed,
          m.confirmDenom,
          rate(m.confirmRate),
          m.cancelled,
          rate(m.cancelRate),
          m.delivered,
          m.deliveryDenom,
          rate(m.deliveryRate),
          m.returned,
          rate(m.returnRate),
          m.expectedRevenue,
          liftLabel(m.expectedLift, m.expectedRevenue),
          m.sales,
        ]),
      },
      {
        heading: 'Call load by hour and weekday (UTC)',
        note: 'One row per weekday, one column per hour. Blank = no contact logged in that hour.',
        columns: [
          { header: 'Day', width: 'auto' },
          ...Array.from({ length: 24 }, (_, h) => ({
            header: String(h).padStart(2, '0'),
            align: 'right' as const,
          })),
        ],
        rows: WEEKDAYS.map((day, wd) =>
          [
            day,
            ...Array.from({ length: 24 }, (_, h) => {
              const cell = p.callLoad.find(
                (c) => c.weekday === wd && c.hour === h,
              );
              return cell ? cell.calls : '';
            }),
          ],
        ),
      },
      {
        heading: 'Call load detail (UTC)',
        note: 'The split behind each heat-map cell: answered, no answer and contacted (a one-way message that went through). Only hours that saw a contact.',
        columns: [
          { header: 'Day', width: 'auto' },
          { header: 'Hour', width: 'auto' },
          { header: 'Contacts', align: 'right' },
          { header: 'Answered', align: 'right' },
          { header: 'No answer', align: 'right' },
          { header: 'Contacted', align: 'right' },
        ],
        rows: [...p.callLoad]
          .sort((a, b) => a.weekday - b.weekday || a.hour - b.hour)
          .map((c) => [
            WEEKDAYS[c.weekday] ?? String(c.weekday),
            `${String(c.hour).padStart(2, '0')}:00`,
            c.calls,
            c.answered,
            c.noAnswer,
            c.sent,
          ]),
      },
    ];
  }

  private toModel(s: JobState): ExportJobModel {
    return {
      id: s.id,
      status: s.status,
      percent: s.status === 'ready' ? 100 : 0,
      rowsDone: 0,
      rowsTotal: 0,
      filename: s.filename,
      downloadUrl:
        s.status === 'ready' ? `/insights/exports/${s.id}` : undefined,
      error: s.error,
      windowLabel: s.windowLabel,
    };
  }
}
