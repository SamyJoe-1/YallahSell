'use strict';

/**
 * Clickshare Excel Exporter
 * =========================
 *
 * Adapted from the standalone `exccel_exporter` prototype. Same contract in
 * spirit — JSON in, workbook out — with the changes the platform needs:
 *
 *   • TYPED CELLS. The prototype wrote every value as whatever ExcelJS inferred
 *     from a string, so 10,000 arrived as text and nobody could sum a column.
 *     Columns now declare text | number | date | bool and are coerced and
 *     number-formatted accordingly.
 *   • STREAMING WRITER. The prototype built the whole workbook in memory. At
 *     100k rows that is the process, not a request. `WorkbookWriter` flushes
 *     rows to the response as they are committed.
 *   • NO CORS: '*'. This service is called server-to-server by the API and must
 *     not be reachable from a browser at all — an open origin on an endpoint
 *     that echoes arbitrary JSON into a downloadable file is an invitation.
 *   • NO STATIC UI, NO SAMPLE DATA ROUTE. Both were prototype scaffolding.
 *
 * It still knows NOTHING about the database, the schema, or the domain. That is
 * what keeps it reusable and keeps ExcelJS's memory profile off the API process.
 */

const express = require('express');
const ExcelJS = require('exceljs');

const app = express();
const PORT = Number(process.env.PORT || 4010);

/* ─── Thumbnails: an inline =IMAGE() formula ──────────────────────────────────
 *
 * A column of `type: 'image'` carries a URL per row. The cell is written as
 * `=IMAGE("<url>", 1)` — a live formula, NOT downloaded bytes.
 *
 * WHY NOT EMBED THE BYTES
 * Embedding means the exporter fetches and decodes every thumbnail before the
 * file exists. At 1k rows that is minutes; at the 30k+ of production it is a
 * non-starter — a quarter-gig workbook that takes an hour to build. The formula
 * approach generates in the same time as a text column, for any row count,
 * because the spreadsheet app fetches each image lazily when the sheet opens.
 *
 * TRADE-OFF, STATED PLAINLY
 *   • Renders in Google Sheets and Excel for the web / Microsoft 365. Older
 *     desktop Excel and LibreOffice show the formula text, not the picture.
 *   • The URL must be reachable by the VIEWER'S browser — i.e. a public URL.
 *     In production media is served from the public domain, so this holds. On a
 *     localhost dev box the images will not resolve in Sheets; that is a dev
 *     cosmetic, the formula itself is correct.
 *   • Mode `1` = fit inside the cell, keep aspect ratio (Google Sheets). Excel
 *     reads the 2nd arg as alt-text and still renders the image.
 */
const IMG_ROW_HEIGHT = 74;
const TEXT_ROW_HEIGHT = 26;
const IMG_COL_WIDTH = 14;

/** `=IMAGE("...")` cell for a URL, or null for anything that is not one. */
function imageFormula(url) {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return null;
  // A double-quote would break out of the string arg. URLs should never contain
  // one; encode it defensively rather than produce a broken formula.
  return { formula: `IMAGE("${url.replace(/"/g, '%22')}", 1)` };
}

/**
 * 200MB ceiling. The API caps an export at 100k rows (~40MB of JSON); this is
 * generous headroom above that and still a bound. An unbounded body parser on a
 * service whose whole job is "accept a large array" is a one-request OOM.
 */
app.use(express.json({ limit: '200mb' }));

const HEADER_BG = 'FF1F4E79';
const ZEBRA_BG = 'FFF2F6FB';

/** Coerce a raw JSON value to what the cell should actually hold. */
function coerce(value, type) {
  if (value === null || value === undefined || value === '') return null;
  switch (type) {
    case 'int':
    case 'plain':
    case 'number': {
      const n = typeof value === 'number' ? value : Number(value);
      // A non-numeric value in a number column is data, not a crash. Keep the
      // original so the sheet shows what was actually there.
      return Number.isFinite(n) ? n : String(value);
    }
    case 'date': {
      const d = value instanceof Date ? value : new Date(String(value));
      return Number.isNaN(d.getTime()) ? String(value) : d;
    }
    case 'bool':
      return value === true || value === 'true' ? 'Yes' : 'No';
    default:
      return typeof value === 'object' ? JSON.stringify(value) : String(value);
  }
}

function numFmt(type) {
  if (type === 'number') return '#,##0.00';
  // `int` — an identifier / raw count, shown plain: no thousands separator, no
  // decimals. `1246`, never `1,246` (which reads as money).
  if (type === 'int') return '0';
  // `plain` — Excel's General: 218 stays 218, 218.5 stays 218.5. Decimals only
  // when the value actually has them; no forced `.00`, no thousands separator.
  if (type === 'plain') return 'General';
  if (type === 'date') return 'yyyy-mm-dd hh:mm';
  return undefined;
}

/** Column spec for the streaming writer. */
function columnSpec(columns) {
  return columns.map((c) => ({
    header: String(c.label ?? c.key),
    key: String(c.key),
    width: c.type === 'image' ? IMG_COL_WIDTH : Number(c.width) || 20,
    style: { numFmt: c.type === 'image' ? undefined : numFmt(c.type) },
  }));
}

/** Style row 1 as the frozen header. */
function styleHeader(headerRow) {
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_BG } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });
}

/**
 * One streaming path for every export. Rows are flushed as they are committed,
 * so peak memory is one row regardless of row count — an `image` column is just
 * a formula cell, it costs nothing extra.
 */
async function writeSheet(wb, sheetName, columns, rows) {
  const sheet = wb.addWorksheet(String(sheetName || 'Export').slice(0, 31), {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = columnSpec(columns);
  const hasImages = columns.some((c) => c.type === 'image');

  const header = sheet.getRow(1);
  styleHeader(header);
  header.commit();
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: columns.length },
  };

  for (let i = 0; i < rows.length; i += 1) {
    const src = rows[i] || {};
    const out = {};
    for (const c of columns) {
      out[c.key] =
        c.type === 'image'
          ? imageFormula(src[c.key])
          : coerce(src[c.key], c.type);
    }
    const row = sheet.addRow(out);
    // A tall row so the fetched image has somewhere to render; without images
    // a still-roomy row, so text never sits flush against the cell borders.
    row.height = hasImages ? IMG_ROW_HEIGHT : TEXT_ROW_HEIGHT;
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    });
    if (i % 2 === 1) {
      row.eachCell((cell) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_BG } };
      });
    }
    row.commit();
  }
  await sheet.commit();
}

/**
 * One streaming path for every export. Rows are flushed as they are committed,
 * so peak memory is one row regardless of row count — an `image` column is just
 * a formula cell, it costs nothing extra. `extraSheets` are written one after
 * another (the streaming writer needs each sheet committed before the next).
 */
async function writeStreaming(res, sheetName, columns, rows, extraSheets = []) {
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: res,
    useSharedStrings: false,
    useStyles: true,
  });
  await writeSheet(wb, sheetName, columns, rows);
  for (const s of extraSheets) {
    await writeSheet(wb, s.name, s.columns, s.rows);
  }
  await wb.commit();
}

/**
 * POST /export
 *   { filename?: string, sheetName?: string,
 *     columns: [{ key, label, type?: text|number|date|bool|image, width? }],
 *     rows: [ {...} ],
 *     extraSheets?: [{ name, columns, rows }] }   // additional worksheets
 *   → 200 application/vnd.openxmlformats-...sheet (binary)
 *
 * `type: 'image'` — the row value is an http(s) URL, written into the cell as
 * `=IMAGE("<url>", 1)`. See the block at the top of this file.
 */
app.post('/export', async (req, res) => {
  const { filename, sheetName, columns, rows, extraSheets } = req.body || {};

  if (!Array.isArray(columns) || !Array.isArray(rows)) {
    return res
      .status(400)
      .json({ error: 'Body must have "columns" (array) and "rows" (array).' });
  }
  if (columns.length === 0) {
    return res.status(400).json({ error: '"columns" must not be empty.' });
  }

  const safeName =
    typeof filename === 'string' && /^[\w.-]{1,120}$/.test(filename)
      ? filename
      : 'export.xlsx';

  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);

  try {
    const extras = Array.isArray(extraSheets)
      ? extraSheets.filter(
          (s) =>
            s && Array.isArray(s.columns) && s.columns.length && Array.isArray(s.rows),
        )
      : [];
    await writeStreaming(res, sheetName, columns, rows, extras);
  } catch (err) {
    console.error('[exporter] failed:', err);
    // Once streaming has begun the headers are already sent, so a mid-stream
    // failure can only be signalled by destroying the connection. The caller
    // sees a truncated response and fails the job — correct, and far better
    // than delivering a silently incomplete workbook.
    if (res.headersSent) res.destroy();
    else res.status(500).json({ error: 'Failed to generate the workbook.' });
  }
});

/* ═══════════════════════════════════════════════════════════════════════════
 * POST /parse — the other direction. Workbook in, JSON out.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * WHY THE PARSER LIVES HERE AND NOT IN THE API OR THE BROWSER
 * -----------------------------------------------------------
 *   • THE BROWSER cannot read .xlsx without a spreadsheet library, and adding
 *     one is a new dependency on the front end. This service already has
 *     ExcelJS and already exists.
 *   • THE API must not grow one either, and — more to the point — must not grow
 *     ExcelJS's memory profile. Parsing a 50k-row workbook allocates the whole
 *     sheet; doing that inside the process that serves every dashboard request
 *     is how one operator's import becomes everybody's latency spike.
 *
 * So the same isolation argument that put the WRITER here applies to the
 * READER, and this service keeps its one property: it knows nothing about
 * Clickshare's database, schema or domain. It turns bytes into a grid of
 * strings. Deciding what those strings MEAN is the API's job.
 *
 * CONTRACT
 *   POST /parse?format=xlsx|csv        body: the raw file bytes
 *   → { headers: string[], rows: string[][], totalRows, truncated }
 *
 * EVERY CELL COMES BACK AS A STRING, deliberately. A phone number is the
 * canonical case: Excel stores 0501234567 as the NUMBER 501234567 and the
 * leading zero — the trunk prefix the normaliser needs — is gone before anyone
 * sees it. Dates, SKU codes like "007-A" and quantities all have the same
 * problem in different clothes. Handing the API strings makes the type
 * decisions happen in one place that knows what each column is for.
 */

const PARSE_MAX_ROWS = 50_000;
const PARSE_MAX_COLS = 100;

/** ExcelJS hands back a value that may be a formula result, a rich text run… */
function cellText(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) {
    // ISO date only. A sheet's dates are never a field we import today, but
    // returning "[object Date]" would be a silent data loss if one ever is.
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'object') {
    // { formula, result } | { richText: [...] } | { text, hyperlink } | { error }
    if (Array.isArray(value.richText)) {
      return value.richText.map((r) => r.text ?? '').join('');
    }
    if ('result' in value) return cellText(value.result);
    if ('text' in value) return String(value.text);
    if ('error' in value) return '';
    return '';
  }
  return String(value).trim();
}

/**
 * CSV, parsed properly rather than by `split(',')`.
 *
 * Addresses contain commas and quotes — "Flat 3, Al Olaya" is ONE field, and
 * the naive split turns it into two, shifting every column after it by one for
 * that row only. That is the bug that imports a phone number into the address
 * column for 4% of a file and nobody notices until the drivers call.
 *
 * Handles: quoted fields, escaped quotes (""), CRLF/LF/CR line endings, and a
 * UTF-8 BOM (which Excel writes, and which otherwise becomes part of the first
 * header's name so nothing maps to it).
 */
function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += ch;
      continue;
    }

    if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
      if (rows.length > PARSE_MAX_ROWS + 1) break;
    } else {
      field += ch;
    }
  }
  // The last line usually has no terminator. Dropping it silently loses one
  // real order per file.
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim()));
}

app.post(
  '/parse',
  express.raw({ type: '*/*', limit: '25mb' }),
  async (req, res) => {
    const format = String(req.query.format || '').toLowerCase();
    const buf = req.body;

    if (!Buffer.isBuffer(buf) || buf.length === 0) {
      return res.status(400).json({ error: 'Send the file as the raw request body.' });
    }

    try {
      let grid;

      if (format === 'csv') {
        grid = parseCsv(buf.toString('utf8'));
      } else {
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(buf);
        // The FIRST sheet, always. Asking the operator which tab to use is a
        // whole extra wizard step to serve a case that is nearly always "the
        // only one there is" — and when it is not, the first is the one they
        // were looking at.
        const sheet = wb.worksheets[0];
        if (!sheet) {
          return res.status(400).json({ error: 'That workbook has no sheets.' });
        }
        grid = [];
        // `includeEmpty: false` skips blank rows, but the SHEET ROW NUMBER is
        // what the whole import reports against — so it is carried explicitly
        // rather than inferred from array position.
        sheet.eachRow({ includeEmpty: false }, (r, rowNumber) => {
          if (grid.length > PARSE_MAX_ROWS + 1) return;
          const cells = [];
          for (let c = 1; c <= Math.min(sheet.columnCount, PARSE_MAX_COLS); c += 1) {
            cells.push(cellText(r.getCell(c).value));
          }
          cells.sheetRow = rowNumber;
          grid.push(cells);
        });
      }

      if (grid.length === 0) {
        return res.status(400).json({ error: 'That file is empty.' });
      }

      // ▲ TRIM THE PHANTOM COLUMNS.
      //
      // `sheet.columnCount` is the widest extent Excel has ever TOUCHED, not the
      // width of the data: a cell that was formatted and then cleared, or a
      // stray space in row 900, permanently widens it. Reading to that width
      // hands the mapping step trailing unnamed columns that hold nothing —
      // and the operator then has to scroll past them wondering which one is
      // theirs. The header row is the authority on how wide the sheet is.
      const rawHeaders = (grid[0] || []).map((h) => String(h || '').trim());
      let width = rawHeaders.length;
      while (width > 0 && rawHeaders[width - 1] === '') width -= 1;

      const headers = rawHeaders.slice(0, width);
      const body = grid.slice(1);

      // A row that is blank across every column is Excel padding, not data.
      // Left in, it becomes an order with no customer and six "missing field"
      // lines in the report for something the operator never typed.
      const rows = [];
      for (let i = 0; i < body.length && rows.length < PARSE_MAX_ROWS; i += 1) {
        const r = body[i];
        if (r.slice(0, width).every((c) => String(c || '').trim() === '')) continue;
        rows.push({
          // 1-based and counted from the top of the FILE, so it matches what
          // the operator sees in the row gutter of their own spreadsheet.
          sheetRow: r.sheetRow ?? i + 2,
          // Padded as well as trimmed: a short row (Excel omits trailing empty
          // cells) must still line up with the header, or every mapped index
          // past the gap reads `undefined` on that row alone.
          cells: Array.from({ length: width }, (_, c) => String(r[c] ?? '')),
        });
      }

      return res.json({
        headers,
        rows,
        totalRows: rows.length,
        truncated: body.length > PARSE_MAX_ROWS,
      });
    } catch (err) {
      console.error('[exporter] parse failed:', err);
      return res
        .status(400)
        .json({ error: 'That file could not be read as a spreadsheet.' });
    }
  },
);

app.get('/health', (_req, res) => res.json({ ok: true }));

// Bound to loopback by default: server-to-server only. Set EXPORT_HOST to
// 0.0.0.0 deliberately when it runs on its own host behind a private network.
app.listen(PORT, process.env.EXPORT_HOST || '127.0.0.1', () => {
  console.log(`[exporter] listening on ${PORT}`);
});
