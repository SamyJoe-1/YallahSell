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
  if (type === 'number') return '#,##0.##';
  if (type === 'date') return 'yyyy-mm-dd hh:mm';
  return undefined;
}

/**
 * POST /export
 *   { filename?: string, sheetName?: string,
 *     columns: [{ key, label, type?, width? }], rows: [ {...} ] }
 *   → 200 application/vnd.openxmlformats-...sheet (binary)
 */
app.post('/export', async (req, res) => {
  const { filename, sheetName, columns, rows } = req.body || {};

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
    // Streaming writer: rows are committed and flushed as they are added, so
    // peak memory is one row, not the whole sheet.
    const wb = new ExcelJS.stream.xlsx.WorkbookWriter({
      stream: res,
      useSharedStrings: false,
      useStyles: true,
    });
    const sheet = wb.addWorksheet(String(sheetName || 'Export').slice(0, 31), {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    sheet.columns = columns.map((c) => ({
      header: String(c.label ?? c.key),
      key: String(c.key),
      width: Number(c.width) || 20,
      style: { numFmt: numFmt(c.type) },
    }));

    const header = sheet.getRow(1);
    header.height = 26;
    header.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_BG } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });
    header.commit();

    // AutoFilter over the header so a 10k-row sheet is usable on arrival
    // instead of being something the recipient has to set up themselves.
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: columns.length },
    };

    for (let i = 0; i < rows.length; i += 1) {
      const src = rows[i] || {};
      const out = {};
      for (const c of columns) out[c.key] = coerce(src[c.key], c.type);

      const row = sheet.addRow(out);
      if (i % 2 === 1) {
        row.eachCell((cell) => {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: ZEBRA_BG },
          };
        });
      }
      row.commit();
    }

    await sheet.commit();
    await wb.commit();
  } catch (err) {
    console.error('[exporter] failed:', err);
    // Headers are already sent once streaming begins, so a mid-stream failure
    // can only be signalled by destroying the connection. The caller sees a
    // truncated response and fails the job — which is correct, and far better
    // than delivering a silently incomplete workbook.
    if (res.headersSent) res.destroy();
    else res.status(500).json({ error: 'Failed to generate the workbook.' });
  }
});

app.get('/health', (_req, res) => res.json({ ok: true }));

// Bound to loopback by default: server-to-server only. Set EXPORT_HOST to
// 0.0.0.0 deliberately when it runs on its own host behind a private network.
app.listen(PORT, process.env.EXPORT_HOST || '127.0.0.1', () => {
  console.log(`[exporter] listening on ${PORT}`);
});
