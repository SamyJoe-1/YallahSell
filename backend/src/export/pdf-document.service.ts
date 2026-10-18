import { Injectable, Logger } from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const PdfPrinter = require('pdfmake') as new (
  fonts: Record<string, unknown>,
) => {
  createPdfKitDocument: (def: unknown) => NodeJS.ReadableStream & {
    end: () => void;
  };
};
// eslint-disable-next-line @typescript-eslint/no-var-requires
const vfsRaw = require('pdfmake/build/vfs_fonts.js') as Record<string, unknown>;
const VFS: Record<string, string> = ((
  vfsRaw.pdfMake as { vfs?: Record<string, string> } | undefined
)?.vfs ??
  (vfsRaw.vfs as Record<string, string> | undefined) ??
  vfsRaw) as Record<string, string>;

/**
 * A generic, section-agnostic PDF builder — provenance header, then N plain
 * data tables.
 *
 * It lives in the export module (not in `reports/`) because it knows nothing
 * about any one section: hand it `{ title, meta, sections }` and it renders a
 * document. The Reports export is its first consumer; anything else that needs
 * "a structured, countable PDF of a table set" uses the same call.
 *
 * DELIBERATELY NOT PRETTY. The owner's brief: "they care about the numbers, not
 * the colours". Portrait A4, 7.5pt body, thin grey rules, repeating header
 * rows, right-aligned numerics, page numbers. No fills, no accent colours, no
 * wide gaps.
 *
 * pdfmake is driven server-side via its `PdfPrinter` class with the bundled
 * Roboto faces supplied from the VFS as Buffers (the npm package ships no
 * loose .ttf files). One printer is built per process.
 */

export interface PdfColumn {
  header: string;
  /** `right` for every numeric column. */
  align?: 'left' | 'right';
  /** pdfmake width: a number (pt), `'auto'`, or `'*'` to share the remainder. */
  width?: number | 'auto' | '*';
}

export interface PdfSection {
  heading: string;
  /** One line under the heading — a caption or unit note. */
  note?: string;
  columns: PdfColumn[];
  rows: Array<Array<string | number | null | undefined>>;
  /**
   * Start this section on a fresh page. For a multi-table document (e.g.
   * Stock Management's combined export, 059/E) — table 1 runs its natural
   * length, table 2 always opens clean rather than mid-page.
   */
  pageBreakBefore?: boolean;
  /** A bold closing row (e.g. period totals), drawn after the data rows. */
  footerRow?: Array<string | number | null | undefined>;
  /** Shade every other row — easier to follow a long ledger across a page. */
  zebra?: boolean;
}

/** One line of the boxed key/value summary under the title. */
export interface PdfSummaryLine {
  label: string;
  value: string;
  /** Emphasise (opening / closing balance). */
  strong?: boolean;
}

export interface PdfDocOptions {
  title: string;
  /** Provenance lines: window, filters, currency, generated-at. */
  meta: string[];
  sections: PdfSection[];
  /** Landscape when a section is very wide. Default portrait. */
  landscape?: boolean;
  /** Boxed key/value block between the meta lines and the first section. */
  summary?: PdfSummaryLine[];
  /** Small print under the summary (e.g. where records begin). */
  summaryNote?: string;
  /** Repeated at the top of every page after the first (e.g. merchant + period). */
  runningHeader?: string;
}

@Injectable()
export class PdfDocumentService {
  private readonly logger = new Logger(PdfDocumentService.name);
  private readonly printer: {
    createPdfKitDocument: (def: unknown) => NodeJS.ReadableStream & {
      end: () => void;
    };
  };

  constructor() {
    const face = (name: string): Buffer => Buffer.from(VFS[name], 'base64');
    this.printer = new PdfPrinter({
      Roboto: {
        normal: face('Roboto-Regular.ttf'),
        bold: face('Roboto-Medium.ttf'),
        italics: face('Roboto-Italic.ttf'),
        bolditalics: face('Roboto-MediumItalic.ttf'),
      },
    });
  }

  async render(opts: PdfDocOptions): Promise<Buffer> {
    const content: unknown[] = [
      { text: opts.title, style: 'title' },
      {
        text: opts.meta.join('\n'),
        style: 'meta',
        margin: [0, 2, 0, 10],
      },
    ];

    if (opts.summary && opts.summary.length > 0) {
      content.push({
        table: {
          widths: ['*', 'auto'],
          body: opts.summary.map((l) => [
            { text: l.label, bold: l.strong, color: '#333333' },
            {
              text: l.value,
              bold: l.strong,
              alignment: 'right',
              fontSize: l.strong ? 9 : 7.5,
            },
          ]),
        },
        layout: {
          hLineWidth: (i: number, node: { table: { body: unknown[] } }) =>
            i === 0 || i === node.table.body.length ? 0.75 : 0.25,
          vLineWidth: (i: number) => (i === 0 || i === 2 ? 0.75 : 0),
          hLineColor: () => '#999999',
          vLineColor: () => '#999999',
          paddingLeft: () => 6,
          paddingRight: () => 6,
          paddingTop: () => 3,
          paddingBottom: () => 3,
        },
        margin: [0, 0, 0, opts.summaryNote ? 3 : 10],
      });
      if (opts.summaryNote) {
        content.push({
          text: opts.summaryNote,
          style: 'note',
          margin: [0, 0, 0, 10],
        });
      }
    }

    for (const section of opts.sections) {
      content.push({
        text: section.heading,
        style: 'heading',
        pageBreak: section.pageBreakBefore ? 'before' : undefined,
      });
      if (section.note) content.push({ text: section.note, style: 'note' });
      content.push(this.table(section));
    }

    const docDefinition = {
      content,
      pageSize: 'A4',
      pageOrientation: opts.landscape ? 'landscape' : 'portrait',
      pageMargins: [28, 32, 28, 36],
      defaultStyle: { font: 'Roboto', fontSize: 7.5, lineHeight: 1.1 },
      styles: {
        title: { fontSize: 14, bold: true, margin: [0, 0, 0, 2] },
        meta: { fontSize: 7, color: '#555555' },
        heading: {
          fontSize: 9,
          bold: true,
          margin: [0, 10, 0, 3],
        },
        note: { fontSize: 6.5, color: '#666666', margin: [0, 0, 0, 3] },
        th: { bold: true, fontSize: 7, color: '#222222' },
      },
      header: (currentPage: number) =>
        opts.runningHeader && currentPage > 1
          ? {
              text: opts.runningHeader,
              fontSize: 6.5,
              color: '#777777',
              margin: [28, 14, 28, 0],
            }
          : null,
      footer: (currentPage: number, pageCount: number) => ({
        text: `${currentPage} / ${pageCount}`,
        alignment: 'center',
        fontSize: 6.5,
        color: '#888888',
        margin: [0, 8, 0, 0],
      }),
    };

    const stream = this.printer.createPdfKitDocument(docDefinition);
    const chunks: Buffer[] = [];
    return new Promise<Buffer>((resolve, reject) => {
      stream.on('data', (c: Buffer) => chunks.push(c));
      stream.on('end', () => resolve(Buffer.concat(chunks)));
      stream.on('error', reject);
      stream.end();
    });
  }

  private table(section: PdfSection): unknown {
    const widths = section.columns.map((c) => c.width ?? 'auto');
    const header = section.columns.map((c) => ({
      text: c.header,
      style: 'th',
      alignment: c.align ?? 'left',
    }));
    const body = [
      header,
      ...(section.rows.length > 0
        ? section.rows.map((row) =>
            row.map((cell, i) => ({
              text: cell === null || cell === undefined ? '' : String(cell),
              alignment: section.columns[i]?.align ?? 'left',
              noWrap: false,
            })),
          )
        : [
            [
              {
                text: 'No rows in this window.',
                colSpan: section.columns.length,
                italics: true,
                color: '#888888',
              },
              ...Array(Math.max(0, section.columns.length - 1)).fill({}),
            ],
          ]),
    ];

    if (section.footerRow && section.rows.length > 0) {
      body.push(
        section.footerRow.map((cell, i) => ({
          text: cell === null || cell === undefined ? '' : String(cell),
          alignment: section.columns[i]?.align ?? 'left',
          bold: true,
          noWrap: false,
        })),
      );
    }
    const last = body.length;

    return {
      table: { headerRows: 1, dontBreakRows: true, widths, body },
      layout: {
        fillColor: (i: number) =>
          // Shading is opt-in (zebra / footerRow), so existing report PDFs
          // keep their exact look.
          i === 0 && (section.zebra || section.footerRow)
            ? '#f1f1f1'
            : section.footerRow && i === last - 1
              ? '#f1f1f1'
              : section.zebra && i % 2 === 0
                ? '#fafafa'
                : null,
        hLineWidth: (i: number) =>
          i === 1 || (section.footerRow && i === last - 1) ? 0.75 : 0.25,
        vLineWidth: () => 0.25,
        hLineColor: () => '#bbbbbb',
        vLineColor: () => '#dddddd',
        paddingLeft: () => 3,
        paddingRight: () => 3,
        paddingTop: () => 1.5,
        paddingBottom: () => 1.5,
      },
      margin: [0, 0, 0, 6],
    };
  }
}
