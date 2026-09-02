import { encodeUtf8, zipStore, type ZipEntry } from "./zip";

/**
 * A minimal but genuine `.xlsx` writer (SpreadsheetML, OOXML) on top of
 * `zipStore` — no dependency, no bundle cost. See `zip.ts` for why.
 *
 * What it supports, because a report needs it:
 *   - several sheets in one workbook (Summary / Daily / By country / ...)
 *   - typed cells, so numbers arrive as numbers and Excel can SUM them
 *   - number formats: integer, currency, percent, date
 *   - a styled header row, frozen, with autofilter
 *   - explicit column widths
 *
 * What it does not do: formulas, merged cells, charts, shared strings. Every
 * text cell is written inline (`t="inlineStr"`), which costs a few bytes per
 * repeated value and removes a whole class of index-desync bugs. At report
 * sizes (thousands of rows) that trade is free.
 */

export type CellFormat = "text" | "int" | "money" | "percent" | "date";

/** Style indices, matching the order of `<cellXfs>` in `STYLES_XML` below. */
const STYLE: Record<CellFormat | "header", number> = {
  text: 0,
  header: 1,
  int: 2,
  money: 3,
  percent: 4,
  date: 5,
};

export interface Column {
  header: string;
  /** Character width, roughly. Excel column widths are in "0" glyph widths. */
  width?: number;
  format?: CellFormat;
}

export interface Sheet {
  /** Tab name. Excel forbids : \ / ? * [ ] and caps it at 31 chars. */
  name: string;
  columns: Column[];
  /**
   * Rows as raw values. `number` is written as a number cell (so it sums),
   * `string` as inline text, `null`/`undefined` as an empty cell — NOT as 0,
   * which would be a made-up measurement.
   */
  rows: Array<Array<string | number | null | undefined>>;
  /** Optional lines written above the table (title, filters, generated-at). */
  notes?: string[];
}

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // Control characters are illegal in XML 1.0 and make Excel refuse the file.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

/** 0 -> A, 25 -> Z, 26 -> AA. */
export function colLetter(index: number): string {
  let n = index;
  let out = "";
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

/** Excel serial date: days since 1899-12-30 (the Lotus leap-year quirk). */
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);
function excelSerial(isoDay: string): number {
  const [y, m, d] = isoDay.split("-").map(Number);
  return Math.round((Date.UTC(y, (m ?? 1) - 1, d ?? 1) - EXCEL_EPOCH) / 86_400_000);
}

/**
 * Excel rejects a workbook whose sheet name breaks its rules (illegal
 * characters, over 31 chars, empty) by refusing to open the FILE, not by
 * renaming the tab — so this fixes, and never fails.
 *
 * Whitespace is collapsed after the substitution: replacing each illegal
 * character with a space otherwise turns "region [2026]: x" into a tab with
 * runs of blanks in the middle of it.
 */
function safeSheetName(name: string, index: number): string {
  const cleaned = name
    .replace(/[:\\/?*[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 31)
    .trim();
  return cleaned || `Sheet${index + 1}`;
}

function cellXml(ref: string, value: string | number | null | undefined, format: CellFormat): string {
  if (value === null || value === undefined || value === "") return "";
  if (format === "date" && typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return `<c r="${ref}" s="${STYLE.date}"><v>${excelSerial(value)}</v></c>`;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    const s = format === "text" ? STYLE.int : STYLE[format];
    return `<c r="${ref}" s="${s}"><v>${value}</v></c>`;
  }
  return `<c r="${ref}" s="${STYLE.text}" t="inlineStr"><is><t xml:space="preserve">${esc(String(value))}</t></is></c>`;
}

function sheetXml(sheet: Sheet): string {
  const notes = sheet.notes ?? [];
  const headerRow = notes.length + 1;
  const parts: string[] = [];

  parts.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>');
  parts.push(
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
  );

  // Freeze everything above the first data row, so scrolling a 900-row daily
  // breakdown keeps the column names on screen.
  parts.push(
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`,
  );
  parts.push('<sheetFormatPr defaultRowHeight="15"/>');

  parts.push("<cols>");
  sheet.columns.forEach((c, i) => {
    parts.push(`<col min="${i + 1}" max="${i + 1}" width="${c.width ?? 16}" customWidth="1"/>`);
  });
  parts.push("</cols>");

  parts.push("<sheetData>");

  notes.forEach((note, i) => {
    parts.push(
      `<row r="${i + 1}"><c r="A${i + 1}" s="${STYLE.text}" t="inlineStr"><is><t xml:space="preserve">${esc(note)}</t></is></c></row>`,
    );
  });

  parts.push(`<row r="${headerRow}" ht="20" customHeight="1">`);
  sheet.columns.forEach((c, i) => {
    parts.push(
      `<c r="${colLetter(i)}${headerRow}" s="${STYLE.header}" t="inlineStr"><is><t xml:space="preserve">${esc(c.header)}</t></is></c>`,
    );
  });
  parts.push("</row>");

  sheet.rows.forEach((row, rIndex) => {
    const r = headerRow + 1 + rIndex;
    parts.push(`<row r="${r}">`);
    row.forEach((value, cIndex) => {
      const fmt = sheet.columns[cIndex]?.format ?? "text";
      parts.push(cellXml(`${colLetter(cIndex)}${r}`, value, fmt));
    });
    parts.push("</row>");
  });

  parts.push("</sheetData>");

  if (sheet.columns.length > 0) {
    const last = colLetter(sheet.columns.length - 1);
    parts.push(
      `<autoFilter ref="A${headerRow}:${last}${headerRow + sheet.rows.length}"/>`,
    );
  }
  parts.push("</worksheet>");
  return parts.join("");
}

const STYLES_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="3">' +
  '<numFmt numFmtId="164" formatCode="#,##0"/>' +
  '<numFmt numFmtId="165" formatCode="&quot;$&quot;#,##0.00"/>' +
  '<numFmt numFmtId="166" formatCode="0.0%"/>' +
  "</numFmts>" +
  '<fonts count="2">' +
  '<font><sz val="11"/><color theme="1"/><name val="Calibri"/></font>' +
  '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
  "</fonts>" +
  '<fills count="3">' +
  '<fill><patternFill patternType="none"/></fill>' +
  '<fill><patternFill patternType="gray125"/></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FF2563FF"/><bgColor indexed="64"/></patternFill></fill>' +
  "</fills>" +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="6">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  "</cellXfs>" +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  "</styleSheet>";

export const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Build a workbook as a downloadable Blob. */
export function buildXlsx(sheets: Sheet[]): Blob {
  const named = sheets.map((s, i) => ({ ...s, name: safeSheetName(s.name, i) }));

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    named
      .map(
        (_, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      )
      .join("") +
    "</Types>";

  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    "</Relationships>";

  const workbook =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
    named
      .map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join("") +
    "</sheets></workbook>";

  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    named
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join("") +
    `<Relationship Id="rId${named.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    "</Relationships>";

  const entries: ZipEntry[] = [
    { name: "[Content_Types].xml", data: encodeUtf8(contentTypes) },
    { name: "_rels/.rels", data: encodeUtf8(rootRels) },
    { name: "xl/workbook.xml", data: encodeUtf8(workbook) },
    { name: "xl/_rels/workbook.xml.rels", data: encodeUtf8(workbookRels) },
    { name: "xl/styles.xml", data: encodeUtf8(STYLES_XML) },
    ...named.map((s, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: encodeUtf8(sheetXml(s)),
    })),
  ];

  return zipStore(entries, XLSX_MIME);
}
