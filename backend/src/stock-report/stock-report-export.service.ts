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
import { StockReportService } from './stock-report.service';
import {
  StockExportFormat,
  StockExportTable,
  StockMovementQueryArgs,
  StockReportFilterInput,
  StockSkuQueryArgs,
  StockMoveSortField,
  StockSkuSortField,
  StockSortDir,
  StockOwnership,
} from './stock-report.models';

/**
 * Stock Management → the server-side PDF export.
 *
 * Same shape as `ReportsExportService`: build the document server-side from the
 * SAME query the page renders, as plain dense tables — every row up to a cap
 * (a dense-table PDF past a few thousand rows is unreadable anyway). xlsx stays
 * on the client (the in-house workbook writer), this path is PDF-only.
 *
 * The tiny Redis-backed registry exists so the download is a one-shot
 * authenticated GET, not base64 in a GraphQL string.
 */

const PDF_ROW_CAP = 5000;
const PAGE = 200;

interface JobState {
  id: string;
  ownerId: string;
  status: 'ready' | 'failed';
  filename: string;
  windowLabel: string;
  error?: string;
}

@Injectable()
export class StockReportExportService {
  private readonly logger = new Logger(StockReportExportService.name);
  private static readonly NS = 'stkexp';
  private static readonly TTL_SEC = 1800;
  private readonly dir = join(process.cwd(), 'storage', 'exports');
  private readonly local = new Map<string, { state: JobState; at: number }>();

  constructor(
    private readonly stock: StockReportService,
    private readonly pdf: PdfDocumentService,
    private readonly cache: CacheService,
  ) {}

  private key(id: string): string {
    return `${StockReportExportService.NS}:job:${id}`;
  }

  private async putState(state: JobState): Promise<void> {
    this.local.set(state.id, { state, at: Date.now() });
    await this.cache.set(
      this.key(state.id),
      state,
      StockReportExportService.TTL_SEC,
    );
  }

  private async getState(id: string): Promise<JobState | null> {
    const hit = await this.cache.get<JobState>(this.key(id));
    if (hit) return hit;
    const local = this.local.get(id);
    if (!local) return null;
    if (Date.now() - local.at > StockReportExportService.TTL_SEC * 1000) {
      this.local.delete(id);
      return null;
    }
    return local.state;
  }

  async start(
    ownerId: bigint,
    filter: StockReportFilterInput,
    table: StockExportTable,
    format: StockExportFormat,
    staff = false,
  ): Promise<ExportJobModel> {
    const id = randomUUID();
    const tbl =
      table === StockExportTable.MOVEMENTS
        ? 'movements'
        : table === StockExportTable.SKUS
          ? 'skus'
          : 'full';
    const scope =
      filter.countryIds && filter.countryIds.length
        ? filter.countryIds.slice(0, 4).join('-')
        : 'all';
    const filename = `Stock_${tbl}_${filter.from}_${filter.to}_${scope}.pdf`;
    const windowLabel = `${filter.from} → ${filter.to}`;

    if (format !== StockExportFormat.PDF) {
      // xlsx is generated client-side (in-house workbook writer). Nothing to do
      // here — the client never asks this path for XLSX, but be explicit.
      throw AppException.validation('Only PDF is generated server-side.');
    }

    try {
      const sections =
        table === StockExportTable.MOVEMENTS
          ? await this.movementSections(filter)
          : table === StockExportTable.SKUS
            ? await this.skuSections(filter, staff)
            : [
                ...(await this.movementSections(filter)),
                ...(await this.skuSections(filter, staff)).map((s) => ({
                  ...s,
                  pageBreakBefore: true,
                })),
              ];
      const buf = await this.pdf.render({
        title: `YallahSell — Stock Management (${tbl})`,
        meta: this.metaLines(filter, table),
        sections,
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
        `stock export ${id} failed: ${e instanceof Error ? e.stack : String(e)}`,
      );
      const state: JobState = {
        id,
        ownerId: String(ownerId),
        status: 'failed',
        filename,
        windowLabel,
        error: 'The PDF could not be generated. Please try again.',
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

  // ── document shape ───────────────────────────────────────────────────────

  private metaLines(
    filter: StockReportFilterInput,
    table: StockExportTable,
  ): string[] {
    return [
      `Table: ${
        table === StockExportTable.MOVEMENTS
          ? 'Stock movements'
          : table === StockExportTable.SKUS
            ? 'SKU roster'
            : 'Stock movements + SKU roster'
      }  ·  window: ${filter.from} to ${filter.to}`,
      `Filters: ${
        [
          filter.countryIds?.length
            ? `countries ${filter.countryIds.join(', ')}`
            : null,
          filter.merchantId ? `merchant #${filter.merchantId}` : null,
          filter.productId ? `product #${filter.productId}` : null,
          filter.skuIds?.length ? `${filter.skuIds.length} SKUs` : null,
          filter.orderIds?.length
            ? `orders ${filter.orderIds.join(', ')}`
            : null,
          filter.saleType ? `type ${filter.saleType}` : null,
          filter.hasOrders == null ? null : filter.hasOrders ? 'with orders' : 'no orders',
          `stock level ${filter.stockLevel}`,
        ]
          .filter(Boolean)
          .join('  ·  ') || 'none'
      }`,
      `Generated: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`,
    ];
  }

  private async movementSections(
    filter: StockReportFilterInput,
  ): Promise<PdfSection[]> {
    const rows: (string | number)[][] = [];
    let page = 1;
    let capped = false;
    let unitsIn = 0;
    let unitsOut = 0;
    let withBy = false;
    for (; (page - 1) * PAGE < PDF_ROW_CAP; page++) {
      const q = new StockMovementQueryArgs();
      q.page = page;
      q.pageSize = PAGE;
      q.sortField = StockMoveSortField.AT;
      q.sortDir = StockSortDir.DESC;
      const res = await this.stock.movements(filter, q);
      capped = res.capped;
      unitsIn = res.unitsIn;
      unitsOut = res.unitsOut;
      for (const r of res.rows) {
        rows.push([
          fmtDate(r.at),
          r.skuCode + (r.variety ? ` (${r.variety})` : ''),
          r.productTitle,
          r.ownership === StockOwnership.MERCHANT
            ? `Merchant${r.ownerName ? ` — ${r.ownerName}` : ''}`
            : 'Marketplace',
          r.byName ?? '—',
          r.orderId ? `#${r.orderId}` : (r.purchaseRef ?? '—'),
          r.statusAtMove.replace('_', ' '),
          r.qty > 0 ? `+${r.qty}` : String(r.qty),
          r.stockAfter,
        ]);
        if (r.byName) withBy = true;
      }
      if (res.rows.length < PAGE || page * PAGE >= res.total) break;
    }
    // "By" is staff-only data; when the server sent none (merchant caller) the
    // column is dropped, matching the page.
    const columns: PdfSection['columns'] = [
      { header: 'Date', width: 'auto' },
      { header: 'SKU', width: '*' },
      { header: 'Product', width: '*' },
      { header: 'Ownership', width: 'auto' },
      { header: 'By', width: 'auto' },
      { header: 'Order', width: 'auto' },
      { header: 'Status at move', width: 'auto' },
      { header: 'Qty', align: 'right' },
      { header: 'Stock after', align: 'right' },
    ];
    if (!withBy) {
      columns.splice(4, 1);
      for (const r of rows) r.splice(4, 1);
    }

    return [
      {
        heading: 'Stock movements',
        note:
          `Units in: ${unitsIn}  ·  units out: ${unitsOut}  ·  ${rows.length} rows` +
          (capped
            ? '  ·  SKU set was capped — narrow the filter for the full set'
            : ''),
        columns,
        rows,
      },
    ];
  }

  private async skuSections(
    filter: StockReportFilterInput,
    staff: boolean,
  ): Promise<PdfSection[]> {
    const rows: (string | number)[][] = [];
    let page = 1;
    let tiles = { totalSkus: 0, outOfStock: 0, lowStock: 0 };
    for (; (page - 1) * PAGE < PDF_ROW_CAP; page++) {
      const q = new StockSkuQueryArgs();
      q.page = page;
      q.pageSize = PAGE;
      q.sortField = StockSkuSortField.CREATED;
      q.sortDir = StockSortDir.DESC;
      const res = await this.stock.skus(filter, q, staff);
      tiles = {
        totalSkus: res.totalSkus,
        outOfStock: res.outOfStock,
        lowStock: res.lowStock,
      };
      for (const r of res.rows) {
        rows.push([
          r.skuCode + (r.variety ? ` (${r.variety})` : ''),
          r.productTitle,
          r.countryCode,
          r.ownership === StockOwnership.MERCHANT
            ? `Merchant${r.ownerName ? ` — ${r.ownerName}` : ''}`
            : 'Marketplace',
          ...(staff ? [r.accountLabel ?? '—'] : []),
          r.stock,
          r.virtualStock,
          r.band,
        ]);
      }
      if (res.rows.length < PAGE || page * PAGE >= res.total) break;
    }

    return [
      {
        heading: 'SKU roster',
        note: `SKUs: ${tiles.totalSkus}  ·  out of stock: ${tiles.outOfStock}  ·  low (1–20): ${tiles.lowStock}  ·  ${rows.length} rows`,
        columns: [
          { header: 'SKU', width: '*' },
          { header: 'Product', width: '*' },
          { header: 'Country', width: 'auto' },
          { header: 'Ownership', width: 'auto' },
          ...(staff ? [{ header: 'Account', width: 'auto' as const }] : []),
          { header: 'Stock', align: 'right' },
          { header: 'Displayed', align: 'right' },
          { header: 'Band', width: 'auto' },
        ],
        rows,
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
        s.status === 'ready' ? `/stock-report/exports/${s.id}` : undefined,
      error: s.error,
      windowLabel: s.windowLabel,
    };
  }
}

function fmtDate(d: string | Date): string {
  return new Date(d).toISOString().replace('T', ' ').slice(0, 16);
}
