import { liftLabel } from './lift';
import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import { PdfDocumentService, type PdfSection } from '../export/pdf-document.service';
import { ExportJobModel } from '../admin/admin.models';
import { ReportsService } from './reports.service';
import {
  ReportFilterInput,
  ReportPayloadModel,
} from './reports.models';

/**
 * Reports → the real PDF export.
 *
 * The owner's brief: "not a shit PDF you dump as Ctrl+P — an actual service
 * object", "every single detail on that report", "structured and countable, not
 * UI and colourful". So this builds the document server-side from the SAME
 * `ReportPayloadModel` the page renders, as plain dense tables — every figure,
 * every bucket, every market, every product.
 *
 * It is NOT wired through `AdminExportService`: that engine is a paged xlsx
 * job that delegates encoding to an external microservice. A report is one
 * bounded object (≤ ~200 buckets, ≤ ~200 markets, ≤ 50 products), so generation
 * is synchronous inside `start()` — the job is `ready` the moment the mutation
 * returns. The tiny Redis-backed registry here exists only so the download is a
 * one-shot authenticated GET (`/reports/exports/:id`), the same shape as the
 * admin export download, rather than base64 inside a GraphQL string.
 *
 * xlsx export stays on the client (the in-house workbook writer already emits
 * every table); this path is PDF-only.
 */

interface JobState {
  id: string;
  ownerId: string;
  status: 'ready' | 'failed';
  filename: string;
  windowLabel: string;
  error?: string;
}

@Injectable()
export class ReportsExportService {
  private readonly logger = new Logger(ReportsExportService.name);
  private static readonly NS = 'rptexp';
  private static readonly TTL_SEC = 1800;
  private readonly dir = join(process.cwd(), 'storage', 'exports');

  /**
   * In-process mirror of the job registry. Redis is the real store (so a poll
   * or a download can land on any pod); this is the fallback for a single node
   * with Redis down — the generated file is already local to this process, so
   * a same-node download is exactly as reachable as `AdminExportService`'s.
   * Entries self-expire on the same TTL.
   */
  private readonly local = new Map<string, { state: JobState; at: number }>();

  constructor(
    private readonly reports: ReportsService,
    private readonly pdf: PdfDocumentService,
    private readonly cache: CacheService,
  ) {}

  private key(id: string): string {
    return `${ReportsExportService.NS}:job:${id}`;
  }

  private async putState(state: JobState): Promise<void> {
    this.local.set(state.id, { state, at: Date.now() });
    await this.cache.set(this.key(state.id), state, ReportsExportService.TTL_SEC);
  }

  private async getState(id: string): Promise<JobState | null> {
    const hit = await this.cache.get<JobState>(this.key(id));
    if (hit) return hit;
    const local = this.local.get(id);
    if (!local) return null;
    if (Date.now() - local.at > ReportsExportService.TTL_SEC * 1000) {
      this.local.delete(id);
      return null;
    }
    return local.state;
  }

  async start(
    ownerId: bigint,
    filter: ReportFilterInput,
  ): Promise<ExportJobModel> {
    const id = randomUUID();
    const stamp = new Date().toISOString().slice(0, 10);
    const scope =
      filter.countryIds && filter.countryIds.length
        ? filter.countryIds.slice(0, 4).join('-')
        : 'all';
    const filename = `Analytics_${filter.from}_${filter.to}_${scope}.pdf`;
    const windowLabel = `${filter.from} → ${filter.to}`;

    try {
      const payload = await this.reports.report(filter);
      const buf = await this.pdf.render({
        title: 'YallahSell — Analytics',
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
        `report export ${id} failed: ${e instanceof Error ? e.stack : String(e)}`,
      );
      const state: JobState = {
        id,
        ownerId: String(ownerId),
        status: 'failed',
        filename,
        windowLabel,
        error: 'The report PDF could not be generated. Please try again.',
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

  // ── document shape ───────────────────────────────────────────────────────

  private metaLines(
    filter: ReportFilterInput,
    p: ReportPayloadModel,
  ): string[] {
    return [
      `Window: ${filter.from} to ${filter.to}  ·  date type: ${filter.dateField}  ·  grain: ${p.grain}`,
      `Markets: ${filter.countryIds && filter.countryIds.length ? filter.countryIds.join(', ') : 'All'}` +
        `${filter.merchantId ? `  ·  merchant #${filter.merchantId}` : ''}` +
        `${filter.productId ? `  ·  product #${filter.productId}` : ''}` +
        `${filter.agentId ? `  ·  agent #${filter.agentId}` : ''}`,
      `Currency: ${p.displayCurrencySymbol} (${p.displayCurrency})${p.converted ? ' (converted from mixed local currencies)' : ''}`,
      `Generated: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`,
    ];
  }

  private sections(p: ReportPayloadModel): PdfSection[] {
    const cur = p.displayCurrency;
    const rate = (n: number): string => `${(n * 100).toFixed(1)}%`;

    return [
      {
        heading: 'Summary',
        columns: [
          { header: 'Metric', width: '*' },
          { header: 'This window', align: 'right', width: 90 },
          { header: 'Previous window', align: 'right', width: 90 },
        ],
        rows: [
          [`Revenue (${cur})`, p.summary.revenue, p.summary.revenuePrev],
          ['Orders', p.summary.orders, p.summary.ordersPrev],
          ['Delivered', p.summary.delivered, p.summary.deliveredPrev],
          [
            `Margin profit (${cur})`,
            p.summary.marginProfit,
            p.summary.marginProfitPrev,
          ],
        ],
      },
      {
        heading: 'Trend by bucket',
        note: 'Every bucket in the window. Orders = all; Confirmed = reached confirmation; Delivered = currently delivered; Up-sell / Cross-sell = orders carrying at least one such line (yes/no per order) and their share of the bucket.',
        columns: [
          { header: 'Bucket', width: 'auto' },
          { header: 'Orders', align: 'right' },
          { header: 'Confirmed', align: 'right' },
          { header: 'Delivered', align: 'right' },
          { header: `Revenue (${cur})`, align: 'right' },
          { header: `Margin (${cur})`, align: 'right' },
          { header: 'Processing', align: 'right' },
          { header: 'In transit', align: 'right' },
          { header: 'Returned', align: 'right' },
          { header: 'Cancelled', align: 'right' },
          { header: 'Up-sell', align: 'right' },
          { header: 'Up %', align: 'right' },
          { header: 'Cross-sell', align: 'right' },
          { header: 'Cross %', align: 'right' },
        ],
        rows: p.trend.map((b) => [
          b.label,
          b.orders,
          b.confirmed,
          b.delivered,
          b.revenue,
          b.marginProfit,
          b.mixProcessing,
          b.mixInTransit,
          b.mixReturned,
          b.mixCancelled,
          b.upsellOrders,
          rate(b.orders > 0 ? b.upsellOrders / b.orders : 0),
          b.crossSellOrders,
          rate(b.orders > 0 ? b.crossSellOrders / b.orders : 0),
        ]),
      },
      {
        heading: 'Revenue by market',
        columns: [
          { header: 'Market', width: '*' },
          { header: 'Code', width: 'auto' },
          { header: 'Currency', width: 'auto' },
          { header: 'Revenue (local)', align: 'right' },
          { header: 'Revenue (USD)', align: 'right' },
        ],
        rows: p.revenueByMarket.map((r) => [
          r.name,
          r.code,
          `${r.currencySymbol} (${r.currency})`,
          r.revenueLocal,
          r.revenueBase,
        ]),
      },
      {
        heading: 'Market performance',
        note: 'Delivery rate = delivered ÷ (confirmed + WFD + DIP + delivered + returned); RTO rate = returned ÷ same. Ordered by revenue.',
        columns: [
          { header: 'Market', width: '*' },
          { header: 'Orders', align: 'right' },
          { header: 'Delivered', align: 'right' },
          { header: 'Deliv. rate', align: 'right' },
          { header: 'RTO rate', align: 'right' },
          { header: `Margin (${cur})`, align: 'right' },
          { header: `Revenue (${cur})`, align: 'right' },
          { header: 'Lift', align: 'right' },
        ],
        rows: p.marketPerformance.map((r) => [
          `${r.name} (${r.code})`,
          r.orders,
          r.delivered,
          rate(r.deliveryRate),
          rate(r.rtoRate),
          r.marginProfit,
          r.revenue,
          liftLabel(r.revenueLift, r.revenue),
        ]),
      },
      {
        heading: 'Top products',
        note: 'Ordered by number of orders containing the product.',
        columns: [
          { header: 'Product', width: '*' },
          { header: 'Id', width: 'auto' },
          { header: 'Orders', align: 'right' },
          { header: 'Delivered', align: 'right' },
          { header: 'Deliv. rate', align: 'right' },
          { header: `Revenue (${cur})`, align: 'right' },
          { header: 'Lift', align: 'right' },
          { header: `Margin (${cur})`, align: 'right' },
        ],
        rows: p.topProducts.map((r) => [
          r.name,
          r.productId,
          r.orders,
          r.delivered,
          rate(r.deliveryRate),
          r.revenue,
          liftLabel(r.revenueLift, r.revenue),
          r.marginProfit,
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
        s.status === 'ready' ? `/reports/exports/${s.id}` : undefined,
      error: s.error,
      windowLabel: s.windowLabel,
    };
  }
}
