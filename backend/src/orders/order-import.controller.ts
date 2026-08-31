/**
 * The three REST endpoints of the bulk importer.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ WHY THESE ARE NOT GraphQL
 * ═════════════════════════════════════════════════════════════════════════════
 * All three move FILES, and GraphQL moves JSON. Pushing a 12MB workbook through
 * it means base64 inside a JSON string — 33% larger, held entirely in memory on
 * both ends, and reassembled by client-side JavaScript. The same argument that
 * earned `/admin/exports/:id` its exception earns these theirs, in both
 * directions.
 *
 * The wizard's actual THINKING — planning, validating, writing — stays on the
 * GraphQL surface where the contract, the permission decorator and the error
 * envelope already live. These routes only carry bytes.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ THE UPLOAD IS A RAW BODY, NOT MULTIPART
 * ═════════════════════════════════════════════════════════════════════════════
 * There is exactly one file and no other form fields, so multipart buys nothing
 * and costs a dependency (`multer`) plus a temp-file lifecycle to get wrong.
 * `express.raw()` is already mounted for this path in `main.ts` — the same
 * mechanism the Shopify webhook uses — and the filename rides in a query
 * parameter, which is all we need it for (choosing the parser).
 */

import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  HttpAuthGuard,
  type AuthedRequest,
} from '../auth/guards/http-auth.guard';
import { AuthzService } from '../authz/authz.service';
import { AppException } from '../common/errors/app.exception';
import { OrderSheetService, type ReportRow } from './order-sheet.service';

/** Body of POST /report — whatever the wizard is holding on screen. */
interface ReportBody {
  rows?: Array<Partial<ReportRow>>;
}

@Controller('orders/import')
@UseGuards(HttpAuthGuard)
export class OrderImportController {
  constructor(
    private readonly sheets: OrderSheetService,
    private readonly authz: AuthzService,
  ) {}

  /**
   * The permission gate, written once.
   *
   * `@Permissions()` is a GraphQL-layer decorator, so a REST route has to ask
   * directly — and it MUST ask. `HttpAuthGuard` proves who you are; it says
   * nothing about whether you may import orders, and a route that skips this
   * is an authenticated user of any role uploading orders for any merchant.
   */
  private async gate(req: AuthedRequest, key: string): Promise<bigint> {
    if (!(await this.authz.hasAll(req.user.id, [key]))) {
      throw AppException.forbidden(
        'You do not have permission to import orders',
      );
    }
    return req.user.id;
  }

  /* ══════════════════════════════════════════════════════════════════════ */

  /**
   * The blank template with worked examples. A plain GET so it can be an
   * ordinary link — nothing to POST, nothing to hold in memory client-side.
   */
  @Get('template')
  async template(
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ): Promise<void> {
    await this.gate(req, 'orders.import');
    const { buf, filename } = await this.sheets.template();
    OrderImportController.sendWorkbook(res, buf, filename);
  }

  /**
   * Upload → grid of strings.
   *
   * The FORMAT is decided from the filename, not from `Content-Type`: browsers
   * report .xlsx as anything from the correct OOXML type to
   * `application/octet-stream` to nothing at all depending on the OS, and a
   * misread here means the whole file fails to parse for a reason nobody can
   * see.
   */
  @Post('parse')
  async parse(
    @Req() req: AuthedRequest,
    @Query('name') name?: string,
  ): Promise<unknown> {
    await this.gate(req, 'orders.import');

    const body: unknown = req.body;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      throw AppException.validation('No file was received.');
    }

    const lower = (name ?? '').toLowerCase();
    if (!/\.(xlsx|xlsm|csv)$/.test(lower)) {
      throw AppException.validation(
        'Upload an .xlsx or .csv file — that is what the template is.',
      );
    }
    return this.sheets.parse(body, lower.endsWith('.csv') ? 'csv' : 'xlsx');
  }

  /**
   * The downloadable report.
   *
   * ▲ THE CLIENT SENDS THE ROWS BACK. That looks odd until you ask where else
   *   they would come from: an import is not a stored entity, the wizard is
   *   already holding every outcome (it renders them), and persisting a report
   *   nobody may ever download means a table, a TTL and a cleanup job for a
   *   file with a lifetime of about ninety seconds.
   *
   *   The rows are echoed straight into a workbook and never touch the
   *   database, so a caller who tampers with them tampers only with their own
   *   download. They are still bounded and coerced below, because "it can only
   *   hurt themselves" is not a reason to accept an unbounded body.
   */
  @Post('report')
  async report(
    @Req() req: AuthedRequest,
    @Res() res: Response,
    @Body() body: ReportBody,
  ): Promise<void> {
    await this.gate(req, 'orders.import');

    const raw = Array.isArray(body?.rows) ? body.rows : [];
    if (raw.length === 0) {
      throw AppException.validation('There is nothing to report.');
    }
    if (raw.length > 50_000) {
      throw AppException.validation('That report is too large to build.');
    }

    const text = (v: unknown, max: number): string =>
      typeof v === 'string' ? v.slice(0, max) : v == null ? '' : String(v).slice(0, max);

    const rows: ReportRow[] = raw.map((r) => ({
      row: Number.isFinite(Number(r.row)) ? Number(r.row) : 0,
      status: text(r.status, 20),
      reference: text(r.reference, 40),
      clientName: text(r.clientName, 120),
      phone: text(r.phone, 40),
      products: text(r.products, 300),
      reason: text(r.reason, 40),
      detail: text(r.detail, 500),
    }));

    const built = await this.sheets.report(rows);
    OrderImportController.sendWorkbook(res, built.buf, built.filename);
  }

  /* ══════════════════════════════════════════════════════════════════════ */

  /**
   * Both filenames are server-generated constants, never user input, so there
   * is no header-injection surface in the Content-Disposition.
   */
  private static sendWorkbook(
    res: Response,
    buf: Buffer,
    filename: string,
  ): void {
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(buf.length));
    // Generated per request from one operator's data. A proxy must never hand
    // this to the next requester.
    res.setHeader('Cache-Control', 'no-store');
    res.end(buf);
  }
}
