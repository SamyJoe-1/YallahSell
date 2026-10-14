import { Body, Controller, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import {
  HttpAuthGuard,
  type AuthedRequest,
} from '../auth/guards/http-auth.guard';
import { AuthzService } from '../authz/authz.service';
import { AppException } from '../common/errors/app.exception';
import type { StockSyncOutcome } from './qs-stock-sync.service';

const TAB_ORDER: Array<{ name: string; statuses: string[] }> = [
  { name: 'Will update', statuses: ['will_update'] },
  { name: 'Updated', statuses: ['updated'] },
  { name: 'To allocate', statuses: ['will_allocate', 'unallocated'] },
  { name: 'Unchanged', statuses: ['unchanged'] },
  { name: 'Not found on QS', statuses: ['not_found'] },
  { name: 'Failed', statuses: ['qs_error', 'conflict'] },
  { name: 'Skipped', statuses: ['skipped', 'no_account'] },
];

const COLS = [
  { key: 'skuCode', label: 'SKU', type: 'text', width: 24 },
  { key: 'productTitle', label: 'Product', type: 'text', width: 36 },
  { key: 'countryCode', label: 'Country', type: 'text', width: 10 },
  { key: 'accountId', label: 'QS account', type: 'text', width: 12 },
  { key: 'before', label: 'Stock before', type: 'number', width: 14 },
  { key: 'qsQuantity', label: 'QS quantity', type: 'number', width: 14 },
  { key: 'after', label: 'Stock after', type: 'number', width: 14 },
  { key: 'owners', label: 'Owners', type: 'number', width: 10 },
  { key: 'unallocated', label: 'Unallocated', type: 'number', width: 14 },
  { key: 'status', label: 'Result', type: 'text', width: 14 },
  { key: 'message', label: 'Detail', type: 'text', width: 54 },
];

const text = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.slice(0, max) : v == null ? '' : String(v).slice(0, max);
const num = (v: unknown): number | null =>
  v === null || v === undefined || v === '' || !Number.isFinite(Number(v))
    ? null
    : Number(v);

/**
 * The downloadable Syncing report. Same contract as the order-import report:
 * the page already holds every outcome, so it posts them back and they are
 * encoded straight into a workbook — never stored. One tab per kind of result
 * (empty tabs are dropped), plus a Summary tab with the counts.
 */
@Controller('qs-stock-sync')
@UseGuards(HttpAuthGuard)
export class QsStockSyncController {
  private readonly url = process.env.EXPORT_SERVICE_URL ?? 'http://localhost:4010';

  constructor(private readonly authz: AuthzService) {}

  @Post('report')
  async report(
    @Req() req: AuthedRequest,
    @Res() res: Response,
    @Body() body: { rows?: Array<Partial<StockSyncOutcome>> },
  ): Promise<void> {
    if (!(await this.authz.hasAll(req.user.id, ['stock.sync']))) {
      throw AppException.forbidden('You do not have permission to sync stock.');
    }
    const raw = Array.isArray(body?.rows) ? body.rows : [];
    if (raw.length === 0) throw AppException.validation('There is nothing to report.');
    if (raw.length > 100_000) throw AppException.validation('That report is too large to build.');

    const rows = raw.map((r) => ({
      skuCode: text(r.skuCode, 120),
      productTitle: text(r.productTitle, 200),
      countryCode: text(r.countryCode, 8),
      accountId: r.accountId == null ? '' : text(r.accountId, 12),
      before: num(r.before),
      qsQuantity: num(r.qsQuantity),
      after: num(r.after),
      owners: num(r.owners),
      unallocated: num(r.unallocated),
      status: text(r.status, 20),
      message: text(r.message, 500),
    }));

    const tabs = TAB_ORDER.map((t) => ({
      name: t.name,
      columns: COLS,
      rows: rows.filter((r) => t.statuses.includes(r.status)),
    }));
    const summary = {
      name: 'Summary',
      columns: [
        { key: 'what', label: 'Result', type: 'text', width: 30 },
        { key: 'count', label: 'SKUs', type: 'number', width: 12 },
      ],
      rows: [
        ...tabs.map((t) => ({ what: t.name, count: t.rows.length })),
        { what: 'Total', count: rows.length },
      ],
    };
    const [first, ...rest] = [summary, ...tabs.filter((t) => t.rows.length > 0)];
    const filename = `qs-stock-sync-${new Date().toISOString().slice(0, 10)}.xlsx`;

    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 60_000);
    try {
      const r = await fetch(`${this.url}/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename,
          sheetName: first.name,
          columns: first.columns,
          rows: first.rows,
          extraSheets: rest,
        }),
        signal: ctl.signal,
      });
      if (!r.ok) throw new Error(`exporter ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', String(buf.length));
      res.setHeader('Cache-Control', 'no-store');
      res.end(buf);
    } catch {
      throw AppException.validation(
        'The spreadsheet service is unavailable. Try again in a moment.',
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
