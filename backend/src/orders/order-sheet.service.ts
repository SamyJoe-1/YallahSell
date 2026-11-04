/**
 * Spreadsheets in, spreadsheets out — the file half of the bulk importer.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ THE API NEVER TOUCHES A WORKBOOK'S BYTES
 * ═════════════════════════════════════════════════════════════════════════════
 * Every route here is a thin proxy to `excel-exporter/`, the standalone service
 * that already owns ExcelJS. That is not indirection for its own sake:
 *
 *   • Parsing a 50k-row workbook allocates the ENTIRE sheet. Doing that inside
 *     the process that serves every dashboard request turns one operator's
 *     import into everyone's latency spike, and one malformed file into an OOM
 *     kill of the API.
 *   • It is also the reason there is no new dependency in `backend/` or
 *     `frontend/` for this whole feature. The browser cannot read .xlsx without
 *     a spreadsheet library; the service that already has one reads it instead.
 *
 * The exporter knows nothing about this database. It turns bytes into a grid of
 * strings and a grid of strings into bytes. What those strings MEAN is decided
 * here and in `OrderImportService`.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ EVERY CELL CROSSES AS A STRING
 * ═════════════════════════════════════════════════════════════════════════════
 * Excel stores `0501234567` as the number 501234567 and the leading trunk zero
 * — the exact digit `normalisePhone` needs — is gone before anyone sees it. SKU
 * codes like `007-A`, quantities and money all have the same problem in
 * different clothes. Strings all the way in; typing happens once, in the
 * validator that knows what each column is for.
 */

import { Injectable, Logger } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception';
import {
  IMPORT_MAX_ROWS,
  SHEET_FIELDS,
  type SheetFieldKey,
} from './order-import.constants';

/** One parsed data row, anchored to the row number the operator can see. */
export interface ParsedRow {
  /** 1-based, counted from the top of the FILE — matches their row gutter. */
  sheetRow: number;
  cells: string[];
}

export interface ParsedSheet {
  headers: string[];
  rows: ParsedRow[];
  totalRows: number;
  truncated: boolean;
}

/** One line of the skip/success report. */
export interface ReportRow {
  row: number;
  status: string;
  orderId: string;
  clientName: string;
  phone: string;
  products: string;
  reason: string;
  detail: string;
}

@Injectable()
export class OrderSheetService {
  private readonly logger = new Logger(OrderSheetService.name);

  private readonly serviceUrl =
    process.env.EXPORT_SERVICE_URL ?? 'http://localhost:4010';

  /**
   * Parsing a big workbook is genuinely slow; encoding a report is not. Both
   * are bounded, because §6: a downstream that accepts the connection and then
   * stalls must not hold a request open forever.
   */
  private static readonly PARSE_TIMEOUT_MS = 120_000;
  private static readonly ENCODE_TIMEOUT_MS = 60_000;

  /* ══════════════════════════════════════════════════════════════════════
   * IN
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Turn an uploaded .xlsx / .csv into a grid of strings.
   *
   * @param bytes  the raw file, exactly as the browser sent it
   * @param format `csv` or `xlsx`; decided from the FILENAME by the controller
   */
  async parse(bytes: Buffer, format: 'csv' | 'xlsx'): Promise<ParsedSheet> {
    if (bytes.length === 0) {
      throw AppException.validation('That file is empty.');
    }

    const sheet = await this.call<ParsedSheet>(
      `/parse?format=${format}`,
      bytes,
      'application/octet-stream',
      OrderSheetService.PARSE_TIMEOUT_MS,
      'json',
    );

    if (!sheet.headers.length) {
      throw AppException.validation(
        'The first row of that file has no column headings.',
      );
    }
    if (!sheet.rows.length) {
      throw AppException.validation(
        'That file has headings but no data rows underneath them.',
      );
    }
    if (sheet.truncated || sheet.totalRows > IMPORT_MAX_ROWS) {
      throw AppException.validation(
        `That file has more than ${IMPORT_MAX_ROWS.toLocaleString()} rows. Split it and import the parts.`,
      );
    }
    return sheet;
  }

  /* ══════════════════════════════════════════════════════════════════════
   * OUT
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * The blank template, with worked example rows.
   *
   * ▲ BUILT FROM `SHEET_FIELDS`, THE SAME LIST THE VALIDATOR READS. A template
   *   hand-written anywhere else is a template that stops matching the parser
   *   it was made for — and the operator finds out two thousand rows later.
   *
   * The example rows are not decoration. Row 1 and row 2 are deliberately the
   * SAME customer with two different products, because "repeat the row and
   * change only the product and quantity" is the single rule nobody guesses,
   * and showing it is worth more than the sentence in the hint column.
   */
  async template(): Promise<{ buf: Buffer; filename: string }> {
    const columns = SHEET_FIELDS.map((f) => ({
      key: f.key,
      label: f.required ? `${f.label} *` : f.label,
      type: f.type === 'money' ? ('number' as const) : (f.type as 'text' | 'number'),
      width: f.key === 'address' ? 34 : f.key === 'note' ? 28 : 18,
    }));

    const rows: Array<Record<SheetFieldKey, string>> = [
      {
        product: 'SKU-1001',
        name: 'Ahmed Al Otaibi',
        mobile: '0501234567',
        address: 'Flat 3, Al Olaya Street, near the pharmacy',
        quantity: '2',
        codAmount: '349.00',
        reference: 'ORD-1042',
        city: 'Riyadh',
        area: 'Al Olaya',
        note: 'Call before 6pm',
        lat: '24.71355',
        lng: '46.67529',
        nationalAddress: 'RQAA2929',
      },
      {
        // Same order, second product. THE ONLY THINGS THAT CHANGE ARE THE
        // PRODUCT AND THE QUANTITY — which is exactly the point of this row.
        product: 'SKU-2004',
        name: 'Ahmed Al Otaibi',
        mobile: '0501234567',
        address: 'Flat 3, Al Olaya Street, near the pharmacy',
        quantity: '1',
        codAmount: '349.00',
        reference: 'ORD-1042',
        city: 'Riyadh',
        area: 'Al Olaya',
        note: 'Call before 6pm',
        lat: '24.71355',
        lng: '46.67529',
        nationalAddress: 'RQAA2929',
      },
      {
        product: 'SKU-1001',
        name: 'Sara Hassan',
        mobile: '+966 55 987 6543',
        address: 'Villa 12, Al Nakheel District',
        quantity: '1',
        codAmount: '199.50',
        reference: '',
        city: 'Jeddah',
        area: '',
        note: '',
        lat: '',
        lng: '',
        nationalAddress: '',
      },
      {
        product: 'SKU-3310',
        name: 'Mohammed Nasser',
        mobile: '00966533112244',
        address: 'Building 8, King Fahd Road',
        quantity: '3',
        codAmount: '780.00',
        reference: '',
        city: 'Dammam',
        area: 'Al Faisaliyah',
        note: 'Leave with the guard',
        lat: '',
        lng: '',
        nationalAddress: '',
      },
      {
        product: 'SKU-4021',
        name: 'Noura Al Qahtani',
        mobile: '966501112233',
        address: 'Apartment 21, Al Rawdah',
        quantity: '1',
        codAmount: '129.00',
        reference: '',
        city: '',
        area: '',
        note: '',
        lat: '',
        lng: '',
        nationalAddress: '',
      },
    ];

    // No totals row: this sheet is filled in and uploaded back, and a "Total"
    // row would be parsed as one more order line.
    const buf = await this.encode(
      'yallahsell-orders-template.xlsx',
      'Orders',
      columns,
      rows,
      { totals: false },
    );
    return { buf, filename: 'yallahsell-orders-template.xlsx' };
  }

  /**
   * The import report.
   *
   * ▲ IT LISTS EVERY ORDER, NOT JUST THE FAILURES. An operator who imported
   *   1,842 of 1,900 needs the 1,842 order ids as much as the 58 reasons —
   *   that column is how they reconcile the sheet they sent against the system
   *   the next morning. `Status` leads so a single filter separates the two.
   */
  async report(rows: ReportRow[]): Promise<{ buf: Buffer; filename: string }> {
    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `order-import-report-${stamp}.xlsx`;
    const buf = await this.encode(
      filename,
      'Import report',
      [
        { key: 'row', label: 'Sheet row', type: 'number', width: 12 },
        { key: 'status', label: 'Status', type: 'text', width: 12 },
        { key: 'orderId', label: 'Order ID', type: 'text', width: 14 },
        { key: 'clientName', label: 'Client', type: 'text', width: 24 },
        { key: 'phone', label: 'Phone', type: 'text', width: 18 },
        { key: 'products', label: 'Products', type: 'text', width: 26 },
        { key: 'reason', label: 'Reason', type: 'text', width: 20 },
        { key: 'detail', label: 'What to fix', type: 'text', width: 52 },
      ],
      rows,
    );
    return { buf, filename };
  }

  /* ══════════════════════════════════════════════════════════════════════ */

  private encode(
    filename: string,
    sheetName: string,
    columns: Array<{ key: string; label: string; type?: string; width?: number }>,
    rows: object[],
    opts: { totals?: boolean } = {},
  ): Promise<Buffer> {
    return this.call<Buffer>(
      '/export',
      Buffer.from(
        JSON.stringify({
          filename,
          sheetName,
          columns,
          rows,
          totals: opts.totals ?? true,
        }),
      ),
      'application/json',
      OrderSheetService.ENCODE_TIMEOUT_MS,
      'binary',
    );
  }

  /**
   * One place that talks to the exporter, so timeout, abort and error handling
   * are written once.
   *
   * ▲ THE DOWNSTREAM'S ERROR NEVER REACHES THE CLIENT VERBATIM (§7). The
   *   operator gets a sentence; the stack, the status code and the body go to
   *   the log, where a developer can read them.
   */
  private async call<T>(
    path: string,
    body: Buffer,
    contentType: string,
    timeoutMs: number,
    expect: 'json' | 'binary',
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${this.serviceUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': contentType },
        body: new Uint8Array(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        // The exporter answers a bad FILE with a 400 and a human sentence —
        // that one is the operator's to see and act on. Anything else is our
        // problem, not theirs.
        if (res.status === 400) {
          const detail = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw AppException.validation(
            detail?.error ?? 'That file could not be read as a spreadsheet.',
          );
        }
        this.logger.error(`exporter ${path} responded ${res.status}`);
        throw AppException.validation(
          'The spreadsheet service is unavailable. Try again in a moment.',
        );
      }

      return (
        expect === 'json'
          ? await res.json()
          : Buffer.from(await res.arrayBuffer())
      ) as T;
    } catch (e) {
      if (e instanceof AppException) throw e;
      // An abort surfaces as a DOMException named 'AbortError'; either way the
      // operator sees the same sentence.
      this.logger.error(
        `exporter ${path} failed: ${e instanceof Error ? e.message : String(e)}`,
      );
      throw AppException.validation(
        'The spreadsheet service did not respond. Try again in a moment.',
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
