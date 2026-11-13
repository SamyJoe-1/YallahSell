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
import { AgentsPerformanceService } from './agents-performance.service';
import { AgentPerfPayloadModel } from './agents-performance.models';

interface JobState {
  id: string;
  ownerId: string;
  status: 'ready' | 'failed';
  filename: string;
  windowLabel: string;
  error?: string;
}

/**
 * Agent performance -> the real PDF export. Same shape as Reports/Insights:
 * generation is synchronous inside `start()` (the payload is bounded — a
 * roster's worth of agents, a window's worth of days), the job is `ready`
 * the moment the mutation returns, and Redis is only the one-shot download
 * registry.
 */
@Injectable()
export class AgentsPerformanceExportService {
  private readonly logger = new Logger(AgentsPerformanceExportService.name);
  private static readonly NS = 'agpexp';
  private static readonly TTL_SEC = 1800;
  private readonly dir = join(process.cwd(), 'storage', 'exports');

  private readonly local = new Map<string, { state: JobState; at: number }>();

  constructor(
    private readonly service: AgentsPerformanceService,
    private readonly pdf: PdfDocumentService,
    private readonly cache: CacheService,
  ) {}

  private key(id: string): string {
    return `${AgentsPerformanceExportService.NS}:job:${id}`;
  }

  private async putState(state: JobState): Promise<void> {
    this.local.set(state.id, { state, at: Date.now() });
    await this.cache.set(
      this.key(state.id),
      state,
      AgentsPerformanceExportService.TTL_SEC,
    );
  }

  private async getState(id: string): Promise<JobState | null> {
    const hit = await this.cache.get<JobState>(this.key(id));
    if (hit) return hit;
    const local = this.local.get(id);
    if (!local) return null;
    if (Date.now() - local.at > AgentsPerformanceExportService.TTL_SEC * 1000) {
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
    const scope =
      filter.countryIds && filter.countryIds.length
        ? filter.countryIds.slice(0, 4).join('-')
        : 'all';
    const filename = `Agent-performance_${filter.from}_${filter.to}_${scope}.pdf`;
    const windowLabel = `${filter.from} -> ${filter.to}`;

    try {
      const payload = await this.service.agentsPerformance(filter);
      const buf = await this.pdf.render({
        title: 'YallahSell — Agent performance',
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
        `agent performance export ${id} failed: ${e instanceof Error ? e.stack : String(e)}`,
      );
      const state: JobState = {
        id,
        ownerId: String(ownerId),
        status: 'failed',
        filename,
        windowLabel,
        error: 'The agent performance PDF could not be generated. Please try again.',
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
    p: AgentPerfPayloadModel,
  ): string[] {
    return [
      `Window: ${filter.from} to ${filter.to}  ·  date type: ${filter.dateField}  ·  grain: ${p.grain}`,
      `Markets: ${filter.countryIds && filter.countryIds.length ? filter.countryIds.join(', ') : 'All'}` +
        `${filter.merchantId ? `  ·  merchant #${filter.merchantId}` : ''}` +
        `${filter.productId ? `  ·  product #${filter.productId}` : ''}` +
        `${filter.agentId ? `  ·  agent #${filter.agentId}` : ''}`,
      `Currency: ${p.displayCurrencySymbol} (${p.displayCurrency})${p.converted ? ' (converted from mixed local currencies)' : ''}`,
      'Delivery rate is taken over each agent’s shipped orders (wfd/dip/delivered/returned). Confirm rate excludes duplicated/pending orders and logistic-type orders. No target/quota column — none is recorded in the database.',
      `Generated: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`,
    ];
  }

  private sections(p: AgentPerfPayloadModel): PdfSection[] {
    const cur = p.displayCurrency;
    const rate = (n: number): string => `${(n * 100).toFixed(1)}%`;
    const s = p.summary;

    return [
      {
        heading: 'Desk summary',
        columns: [
          { header: 'Metric', width: '*' },
          { header: 'This window', align: 'right', width: 100 },
          { header: 'Previous window', align: 'right', width: 100 },
        ],
        rows: [
          ['Active agents', s.activeAgents, s.activeAgentsPrev],
          ['Confirm rate', rate(s.confirmRate), rate(s.confirmRatePrev)],
          ['Delivery rate', rate(s.deliveryRate), rate(s.deliveryRatePrev)],
          ['Answer rate', rate(s.answerRate), rate(s.answerRatePrev)],
          [`Revenue (${cur})`, s.revenue, s.revenuePrev],
        ],
      },
      {
        heading: 'Agent scorecard',
        columns: [
          { header: 'Agent', width: '*' },
          { header: 'Username', width: 90 },
          { header: 'Days active', align: 'right' },
          { header: 'Answered', align: 'right' },
          { header: 'Answer rate', align: 'right' },
          { header: 'Confirmed', align: 'right' },
          { header: 'Conf. denom', align: 'right' },
          { header: 'Confirm rate', align: 'right' },
          { header: 'Delivered', align: 'right' },
          { header: 'Deliv. denom', align: 'right' },
          { header: 'Deliv. rate', align: 'right' },
          { header: `Expected Revenue (${cur})`, align: 'right' },
          { header: 'Exp. lift', align: 'right' },
          { header: `Sales (${cur})`, align: 'right' },
        ],
        rows: p.byAgent.map((a) => [
          a.name,
          a.username,
          a.daysActive,
          a.answered,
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
        heading: 'Daily desk performance',
        columns: [
          { header: 'Date', width: 'auto' },
          { header: 'Active agents', align: 'right' },
          { header: 'Answered', align: 'right' },
          { header: 'Reachable', align: 'right' },
          { header: 'Answer rate', align: 'right' },
          { header: 'Confirmed', align: 'right' },
          { header: 'Conf. denom', align: 'right' },
          { header: 'Confirm rate', align: 'right' },
          { header: 'Delivered', align: 'right' },
          { header: 'Deliv. denom', align: 'right' },
          { header: 'Deliv. rate', align: 'right' },
          { header: `Expected Revenue (${cur})`, align: 'right' },
          { header: 'Exp. lift', align: 'right' },
          { header: `Sales (${cur})`, align: 'right' },
        ],
        rows: p.byDate.map((d) => [
          d.date,
          d.activeAgents,
          d.answered,
          d.answered + d.noAnswer,
          rate(d.answerRate),
          d.confirmed,
          d.confirmDenom,
          rate(d.confirmRate),
          d.delivered,
          d.deliveryDenom,
          rate(d.deliveryRate),
          d.expectedRevenue,
          liftLabel(d.expectedLift, d.expectedRevenue),
          d.sales,
        ]),
      },
      {
        heading: 'Agent by day',
        note: `${p.detail.length} rows.`,
        columns: [
          { header: 'Date', width: 'auto' },
          { header: 'Agent', width: '*' },
          { header: 'Answered', align: 'right' },
          { header: 'Reachable', align: 'right' },
          { header: 'Answer rate', align: 'right' },
          { header: 'Confirmed', align: 'right' },
          { header: 'Conf. denom', align: 'right' },
          { header: 'Confirm rate', align: 'right' },
          { header: 'Delivered', align: 'right' },
          { header: 'Deliv. denom', align: 'right' },
          { header: 'Deliv. rate', align: 'right' },
          { header: `Expected Revenue (${cur})`, align: 'right' },
          { header: 'Exp. lift', align: 'right' },
          { header: `Sales (${cur})`, align: 'right' },
        ],
        rows: p.detail.map((r) => [
          r.date,
          r.name,
          r.answered,
          r.answered + r.noAnswer,
          rate(r.answerRate),
          r.confirmed,
          r.confirmDenom,
          rate(r.confirmRate),
          r.delivered,
          r.deliveryDenom,
          rate(r.deliveryRate),
          r.expectedRevenue,
          liftLabel(r.expectedLift, r.expectedRevenue),
          r.sales,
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
        s.status === 'ready' ? `/agents-performance/exports/${s.id}` : undefined,
      error: s.error,
      windowLabel: s.windowLabel,
    };
  }
}
