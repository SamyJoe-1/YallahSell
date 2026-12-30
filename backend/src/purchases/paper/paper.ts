import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { chars, ltr, plain, visual, type Char, type Piece } from './bidi';

/**
 * The look of every printed purchase paper: logo and number on top, numbered
 * green sections, black table heads, thin boxes. Right to left in Arabic, left
 * to right in English. It only draws; purchase-papers.ts decides what is said.
 *
 * Built on the pdfkit that pdfmake already ships, because pdfmake itself has no
 * right-to-left text or tables.
 */

interface PdfFont {
  hasGlyphForCodePoint(code: number): boolean;
}
interface PdfDoc {
  y: number;
  registerFont(name: string, src: Buffer): PdfDoc;
  font(name: string): PdfDoc;
  fontSize(n: number): PdfDoc;
  widthOfString(s: string): number;
  fillColor(c: string): PdfDoc;
  strokeColor(c: string): PdfDoc;
  lineWidth(n: number): PdfDoc;
  rect(x: number, y: number, w: number, h: number): PdfDoc;
  moveTo(x: number, y: number): PdfDoc;
  lineTo(x: number, y: number): PdfDoc;
  fill(): PdfDoc;
  stroke(): PdfDoc;
  save(): PdfDoc;
  restore(): PdfDoc;
  rotate(deg: number, o: { origin: [number, number] }): PdfDoc;
  text(s: string, x: number, y: number, o: object): PdfDoc;
  openImage(src: Buffer): { width: number; height: number };
  image(src: unknown, x: number, y: number, o: object): PdfDoc;
  addPage(): PdfDoc;
  switchToPage(n: number): PdfDoc;
  bufferedPageRange(): { count: number };
  on(e: 'data', f: (b: Buffer) => void): PdfDoc;
  on(e: 'end', f: () => void): PdfDoc;
  on(e: 'error', f: (e: Error) => void): PdfDoc;
  end(): void;
}

const fromPdfmake = createRequire(require.resolve('pdfmake'));
const PDFDocument = fromPdfmake('@foliojs-fork/pdfkit') as new (
  o: object,
) => PdfDoc;
const fontkit = fromPdfmake('@foliojs-fork/fontkit') as {
  create(b: Buffer): PdfFont;
};

type Face = 'bold' | 'thin' | 'spare';
const FILES: Record<Face, string> = {
  bold: 'XBRiyaz-Bold.ttf',
  thin: 'XBRiyaz.ttf',
  // Cyrillic, Greek and others the main font has no letters for.
  spare: 'DejaVuSansCondensed-Bold.ttf',
};
interface Assets {
  files: Record<Face, Buffer>;
  main: PdfFont;
  logo: Buffer;
}
let loaded: Assets | null = null;
function assets(): Assets {
  if (loaded) return loaded;
  const read = (f: string): Buffer =>
    readFileSync(join(__dirname, 'assets', f));
  const files = {
    bold: read(FILES.bold),
    thin: read(FILES.thin),
    spare: read(FILES.spare),
  };
  loaded = { files, main: fontkit.create(files.bold), logo: read('logo.png') };
  return loaded;
}

const MM = 72 / 25.4;
/** The sizes below are CSS pixels, the unit of the original design. */
const PX = 0.75;
const INK = '#1a1a1a';
const TEXT = '#111111';
const GREEN = '#0f8a6d';
const LABEL = '#666666';
const MUTED = '#777777';
const ZEBRA = '#f6f6f6';

interface Scale {
  top: number;
  bottom: number;
  side: number;
  edge: number;
  ref: number;
  issued: number;
  name: number;
  foot: number;
  secSize: number;
  secNo: number;
  secGap: [number, number];
  secLine: number;
  rule: number;
  kv: { k: number; v: number; pad: number; lead: number };
  th: { size: number; padY: number; padX: number; lead: number };
  td: { size: number; padY: number; padX: number; lead: number };
  muted: number;
  box: { padY: number; padX: number; lead: number; gap: number };
  party: { role: number; name: number; line: number };
  sum: {
    label: number;
    value: number;
    padY: number;
    padX: number;
    lead: number;
  };
}

/** One order or manifest: roomy. */
const NORMAL: Scale = {
  top: 26 * MM,
  bottom: 18 * MM,
  side: 13 * MM,
  edge: 8 * MM,
  ref: 17,
  issued: 9.5,
  name: 10.5,
  foot: 9,
  secSize: 13,
  secNo: 11,
  secGap: [18, 8],
  secLine: 1.9,
  rule: 1.5,
  kv: { k: 11, v: 12, pad: 5, lead: 1.9 },
  th: { size: 10.5, padY: 6, padX: 7, lead: 1.8 },
  td: { size: 11, padY: 6, padX: 7, lead: 1.8 },
  muted: 10,
  box: { padY: 9, padX: 11, lead: 2.15, gap: 12 },
  party: { role: 10.5, name: 15, line: 11 },
  sum: { label: 10.5, value: 14, padY: 8, padX: 10, lead: 1.9 },
};
/** Wallet: a whole order on one page. */
const COMPACT: Scale = {
  top: 24 * MM,
  bottom: 15 * MM,
  side: 12 * MM,
  edge: 7 * MM,
  ref: 14,
  issued: 9,
  name: 9,
  foot: 8,
  secSize: 11.5,
  secNo: 9.5,
  secGap: [10, 5],
  secLine: 1.4,
  rule: 1.25,
  kv: { k: 9.5, v: 10, pad: 3, lead: 1.4 },
  th: { size: 9, padY: 5, padX: 6, lead: 1.45 },
  td: { size: 9, padY: 4, padX: 5, lead: 1.35 },
  muted: 8.5,
  box: { padY: 6, padX: 10, lead: 1.55, gap: 10 },
  party: { role: 9.5, name: 13, line: 9.5 },
  sum: { label: 9.5, value: 12.5, padY: 5, padX: 8, lead: 1.45 },
};

interface Style {
  size: number;
  color: string;
  face: Face;
  boxed: boolean;
}
/** A piece of text that differs from the text around it. */
export interface Span {
  t: string;
  size?: number;
  color?: string;
  thin?: boolean;
  /** A thin frame around it. */
  boxed?: boolean;
  muted?: boolean;
}
export type Line = string | Span | Array<string | Span>;
type Align = 'start' | 'end' | 'center';
interface Para {
  line: Line;
  size: number;
  color: string;
  lead: number;
}
interface Fitted {
  pieces: Array<Piece<Style> & { w: number }>;
  w: number;
  size: number;
  h: number;
}

export interface GridColumn {
  label: string;
  /** Share of the page, 0-100. Left out = takes what is left. */
  width?: number;
  /** `end` = amounts and counts: never broken over two lines. */
  align?: Align;
}
export type GridCell = Line | { lines: Line[] } | null;
export interface GridFoot {
  /** The first cell covers this many columns. */
  span: number;
  cells: GridCell[];
}
export interface Party {
  role: string;
  name: string;
  lines: Line[];
}
export interface SummaryCell {
  label: string;
  value: string;
  note?: string;
  /** Words, not money: one size smaller. */
  words?: boolean;
}
export interface PaperOptions {
  rtl: boolean;
  /** The small grey line under the logo. */
  name: string;
  /** The big number in the other corner. */
  ref: string;
  issued: string;
  footer?: { text: string; page: (n: number, of: number) => string };
  compact?: boolean;
  landscape?: boolean;
  /** Drawn at the foot of the last page. */
  bottomSpace?: number;
}

const breathe = (): Promise<void> => new Promise((r) => setImmediate(r));

export class Paper {
  /** Everything printed, in reading order. The tests read this. */
  readonly texts: string[] = [];
  private readonly doc: PdfDoc;
  private readonly s: Scale;
  private readonly out: Promise<Buffer>;
  private readonly logo: { width: number; height: number };
  private readonly w: number;
  private readonly h: number;
  private readonly widths = new Map<string, number>();
  private y: number;
  private pages = 1;

  constructor(private readonly o: PaperOptions) {
    const a = assets();
    this.s = o.compact ? COMPACT : NORMAL;
    this.doc = new PDFDocument({
      size: 'A4',
      layout: o.landscape ? 'landscape' : 'portrait',
      margin: 0,
      bufferPages: true,
      info: { Title: `${plain(o.ref)} - ${o.name}`, Creator: 'YallahSell' },
    });
    [this.w, this.h] = o.landscape ? [841.89, 595.28] : [595.28, 841.89];
    for (const f of Object.keys(a.files) as Face[])
      this.doc.registerFont(f, a.files[f]);
    this.logo = this.doc.openImage(a.logo);
    this.y = this.s.top;
    const parts: Buffer[] = [];
    this.out = new Promise((resolve, reject) => {
      this.doc.on('data', (b) => parts.push(b));
      this.doc.on('end', () => resolve(Buffer.concat(parts)));
      this.doc.on('error', reject);
    });
  }

  // ── Text ──────────────────────────────────────────────────────────────────

  private styled(line: Line, size: number, color: string): Char<Style>[] {
    const spans = Array.isArray(line) ? line : [line];
    return spans.flatMap((x) => {
      const s: Span = typeof x === 'string' ? { t: x } : x;
      const at = (face: Face): Style => ({
        size: s.size ?? (s.muted ? this.s.muted : size),
        color: s.color ?? (s.muted ? MUTED : color),
        face,
        boxed: s.boxed ?? false,
      });
      const main = at(s.thin ? 'thin' : 'bold');
      const spare = at('spare');
      return chars(s.t, main).map((c) =>
        assets().main.hasGlyphForCodePoint(c.c.codePointAt(0)!)
          ? c
          : { ...c, style: spare },
      );
    });
  }

  private width(text: string, st: Style): number {
    const key = `${st.face}${st.size}|${text}`;
    let w = this.widths.get(key);
    if (w === undefined) {
      w = this.doc
        .font(st.face)
        .fontSize(st.size * PX)
        .widthOfString(text);
      if (this.widths.size > 20_000) this.widths.clear();
      this.widths.set(key, w);
    }
    return w;
  }

  private measure(line: readonly Char<Style>[]): number {
    return visual(line, this.o.rtl).reduce(
      (a, p) => a + this.width(p.text, p.style),
      0,
    );
  }

  /** Breaks at spaces; a word wider than the space is cut. */
  private wrap(all: Char<Style>[], max: number): Char<Style>[][] {
    const lines: Char<Style>[][] = [];
    let line: Char<Style>[] = [];
    let used = 0;
    const flush = (): void => {
      while (line.length > 0 && line[line.length - 1].c === ' ') line.pop();
      lines.push(line);
      line = [];
      used = 0;
    };
    let i = 0;
    while (i < all.length) {
      let end = i;
      const space = all[i].c === ' ';
      while (end < all.length && (all[end].c === ' ') === space) end += 1;
      let word = all.slice(i, end);
      i = end;
      let w = this.measure(word);
      if (used + w > max + 0.01 && !space && line.length > 0) flush();
      if (space && line.length === 0 && lines.length > 0) continue;
      while (!space && w > max && word.length > 1) {
        let n = word.length - 1;
        while (n > 1 && this.measure(word.slice(0, n)) > max) n -= 1;
        lines.push(word.slice(0, n));
        word = word.slice(n);
        w = this.measure(word);
      }
      line.push(...word);
      used += w;
    }
    flush();
    return lines;
  }

  private fit(paras: Para[], max: number): Fitted[] {
    return paras.flatMap((p) =>
      this.wrap(this.styled(p.line, p.size, p.color), max).map((line) => {
        const pieces = visual(line, this.o.rtl).map((x) => ({
          ...x,
          w: this.width(x.text, x.style),
        }));
        return {
          pieces,
          w: pieces.reduce((a, x) => a + x.w, 0),
          size: p.size,
          h: p.size * p.lead * PX,
        };
      }),
    );
  }

  /** `x`, `y` = the box's left and top; returns nothing, moves nothing. */
  private put(
    lines: readonly Fitted[],
    x: number,
    y: number,
    w: number,
    align: Align = 'start',
  ): void {
    const right = align === 'start' ? this.o.rtl : !this.o.rtl;
    let top = y;
    for (const l of lines) {
      const free = w - l.w;
      let at = x + (align === 'center' ? free / 2 : right ? free : 0);
      const base = top + l.h / 2 + l.size * PX * 0.34;
      for (let i = 0; i < l.pieces.length; i += 1) {
        const p = l.pieces[i];
        if (p.style.boxed && !l.pieces[i - 1]?.style.boxed) {
          let bw = 0;
          for (let j = i; l.pieces[j]?.style.boxed; j += 1) bw += l.pieces[j].w;
          this.frame(
            at,
            top + l.h / 2 - l.size * PX * 0.88,
            bw,
            l.size * PX * 1.76,
          );
        }
        this.doc
          .font(p.style.face)
          .fontSize(p.style.size * PX)
          .fillColor(p.style.color)
          .text(p.text, at, base, {
            lineBreak: false,
            baseline: 'alphabetic',
          });
        at += p.w;
      }
      top += l.h;
    }
  }

  private static height(lines: readonly Fitted[]): number {
    return lines.reduce((a, l) => a + l.h, 0);
  }
  private say(line: Line): void {
    const spans = Array.isArray(line) ? line : [line];
    this.texts.push(
      plain(spans.map((x) => (typeof x === 'string' ? x : x.t)).join('')),
    );
  }

  // ── Shapes ────────────────────────────────────────────────────────────────

  private frame(x: number, y: number, w: number, h: number): void {
    this.doc.lineWidth(PX).strokeColor(INK).rect(x, y, w, h).stroke();
  }
  private rule(
    y: number,
    px: number,
    color: string,
    x?: number,
    w?: number,
  ): void {
    const from = x ?? this.s.side;
    this.doc
      .lineWidth(px * PX)
      .strokeColor(color)
      .moveTo(from, y)
      .lineTo(from + (w ?? this.inner), y)
      .stroke();
  }
  private fill(
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
  ): void {
    this.doc.fillColor(color).rect(x, y, w, h).fill();
  }

  private get inner(): number {
    return this.w - 2 * this.s.side;
  }
  /** Left edge of something `w` wide that starts `from` the reading side. */
  private left(from: number, w: number): number {
    return this.o.rtl ? this.w - this.s.side - from - w : this.s.side + from;
  }
  private get end(): number {
    return this.h - this.s.bottom;
  }
  private room(h: number): boolean {
    if (this.y + h <= this.end + 0.5) return true;
    this.newPage();
    return false;
  }

  newPage(): void {
    this.doc.addPage();
    this.pages += 1;
    this.y = this.s.top;
  }

  /** Lets other requests run between two orders of a long file. */
  pause(): Promise<void> {
    return breathe();
  }

  // ── Blocks ────────────────────────────────────────────────────────────────

  /** `follow` = the least that must fit under it on the same page. */
  section(no: string, title: string, follow = 60): void {
    const s = this.s;
    const h = s.secSize * s.secLine * PX;
    const gap = this.y > s.top ? s.secGap[0] * PX : 0;
    if (!this.room(gap + h + follow)) this.y = s.top;
    else this.y += gap;
    this.say(title);
    const line = this.fit(
      [
        {
          line: [
            { t: `${no}  `, size: s.secNo, color: '#999999', thin: true },
            title,
          ],
          size: s.secSize,
          color: GREEN,
          lead: s.secLine,
        },
      ],
      this.inner,
    );
    this.put(line, s.side, this.y, this.inner);
    this.y += Paper.height(line) + 3 * PX;
    this.rule(this.y, s.rule, INK);
    this.y += s.secGap[1] * PX;
  }

  /** The black band that opens each order of a wallet. */
  band(ref: string, date: string): void {
    const h = 14 * 1.4 * PX + 12 * PX;
    this.texts.push(plain(ref));
    this.fill(this.s.side, this.y, this.inner, h, INK);
    const pad = 10 * PX;
    this.put(
      this.fit(
        [
          {
            line: [
              ltr(ref),
              '    ',
              { t: ltr(date), size: 9, color: '#cfcfcf' },
            ],
            size: 14,
            color: '#ffffff',
            lead: 1.4,
          },
        ],
        this.inner,
      ),
      this.s.side + pad,
      this.y + 6 * PX,
      this.inner - 2 * pad,
    );
    this.y += h + 5 * PX;
  }

  parties(list: Party[]): void {
    const { box, party } = this.s;
    const half = this.inner / 2;
    const gap = box.gap * PX;
    const boxes = list.map((p, i) => {
      // The second box gives up the gap, as in the original.
      const w = i === 0 ? half : half - gap;
      const paras: Para[] = [
        { line: p.role, size: party.role, color: GREEN, lead: box.lead },
        { line: p.name, size: party.name, color: TEXT, lead: box.lead },
        ...p.lines.map((line) => ({
          line,
          size: party.line,
          color: '#444444',
          lead: box.lead,
        })),
      ];
      paras.forEach((x) => this.say(x.line));
      const lines = this.fit(paras, w - 2 * box.padX * PX);
      return { w, lines, h: Paper.height(lines) + 2 * box.padY * PX };
    });
    const h = Math.max(...boxes.map((b) => b.h));
    this.room(h);
    boxes.forEach((b, i) => {
      const x = this.left(i === 0 ? 0 : half + gap, b.w);
      this.frame(x, this.y, b.w, b.h);
      this.put(
        b.lines,
        x + box.padX * PX,
        this.y + box.padY * PX,
        b.w - 2 * box.padX * PX,
      );
    });
    this.y += h;
  }

  /** A loose line under a block: label in green, text in black. */
  note(label: string, text: string): void {
    this.texts.push(`${label} ${plain(text)}`);
    this.y += 8 * PX;
    const lines = this.fit(
      [
        {
          line: [{ t: `${label} `, size: 10.5, color: GREEN }, text],
          size: 11,
          color: TEXT,
          lead: 1.9,
        },
      ],
      this.inner,
    );
    this.room(Paper.height(lines));
    this.put(lines, this.s.side, this.y, this.inner);
    this.y += Paper.height(lines);
  }

  /** Label on the reading side, value beside it, thin rule under each. */
  facts(rows: Array<[string, Line]>): void {
    const { kv, side } = this.s;
    const kw = this.inner * 0.3;
    const pad = kv.pad * PX;
    for (const [k, v] of rows) {
      this.say([k, ' ', ...(Array.isArray(v) ? v : [v])]);
      const key = this.fit(
        [{ line: k, size: kv.k, color: LABEL, lead: (kv.lead * kv.v) / kv.k }],
        kw - 8 * PX,
      );
      let val = this.fit(
        [{ line: v, size: kv.v, color: TEXT, lead: kv.lead }],
        this.inner - kw,
      );
      // A note longer than the page goes on over the next one.
      while (val.length > 0) {
        const lineH = val[0].h;
        const fits = Math.floor((this.end - this.y - 2 * pad) / lineH);
        if (fits < Math.min(val.length, 2)) {
          this.newPage();
          continue;
        }
        const now = val.slice(0, fits);
        val = val.slice(fits);
        this.put(key, this.left(0, kw), this.y + pad, kw);
        this.put(
          now,
          this.left(kw, this.inner - kw),
          this.y + pad,
          this.inner - kw,
        );
        this.y += Math.max(Paper.height(key), Paper.height(now)) + 2 * pad;
      }
      this.rule(this.y, 1, '#e0e0e0', side);
    }
  }

  /** Money boxes, three in a row. */
  summary(cells: SummaryCell[]): void {
    const c = this.s.sum;
    const per = 3;
    for (let i = 0; i < cells.length; i += per) {
      const row = cells.slice(i, i + per);
      const w = this.inner / per;
      const fitted = row.map((x) => {
        this.texts.push(plain(`${x.label} ${x.value} ${x.note ?? ''}`).trim());
        return this.fit(
          [
            { line: x.label, size: c.label, color: LABEL, lead: c.lead },
            {
              line: x.value,
              size: x.words ? c.value - 2 : c.value,
              color: TEXT,
              lead: c.lead,
            },
            ...(x.note
              ? [
                  {
                    line: x.note,
                    size: this.s.muted,
                    color: MUTED,
                    lead: c.lead,
                  },
                ]
              : []),
          ],
          w - 2 * c.padX * PX,
        );
      });
      const h =
        Math.max(...fitted.map((l) => Paper.height(l))) + 2 * c.padY * PX;
      this.room(h);
      for (let n = 0; n < per; n += 1) {
        const x = this.left(n * w, w);
        this.frame(x, this.y, w, h);
        const lines = fitted[n] ?? [];
        this.put(
          lines,
          x + c.padX * PX,
          this.y + (h - Paper.height(lines)) / 2,
          w - 2 * c.padX * PX,
        );
      }
      this.y += h;
    }
  }

  private columns(
    cols: GridColumn[],
    rows: GridCell[][],
    foot: GridFoot[],
  ): number[] {
    const pad = 2 * this.s.th.padX * PX;
    const { td, th } = this.s;
    // Enough rows to know the widest value; a long list repeats itself.
    const sample = [
      ...rows.slice(0, 400),
      // Totals are the widest numbers of all; their label spans and may wrap.
      ...foot.map((f) => [
        ...Array<GridCell>(f.span).fill(null),
        ...f.cells.slice(1),
      ]),
    ];
    const need = cols.map((c, i) => {
      const widest = (words: boolean): number =>
        Math.max(
          0,
          ...this.wrap(this.styled(c.label, th.size, TEXT), 1e6).flatMap((l) =>
            this.parts(l, words).map((x) => this.measure(x)),
          ),
          ...sample.flatMap((r) =>
            Paper.lines(r[i]).flatMap((line) =>
              this.parts(this.styled(line, td.size, TEXT), words).map((x) =>
                this.measure(x),
              ),
            ),
          ),
        ) +
        pad +
        1;
      return {
        min: widest(c.align !== 'end'),
        natural: Math.min(widest(false), this.inner * 0.42),
      };
    });
    const total = this.inner;
    const loose = cols.flatMap((c, i) => (c.width === undefined ? [i] : []));
    const w = cols.map((c, i) =>
      c.width === undefined
        ? 0
        : Math.max((c.width / 100) * total, need[i].min),
    );
    const left = total - w.reduce((a, x) => a + x, 0);
    const wish = loose.reduce((a, i) => a + need[i].natural, 0);
    if (
      loose.length > 0 &&
      left >= loose.reduce((a, i) => a + need[i].min, 0)
    ) {
      // Everyone gets his minimum; the rest is shared by what each would like.
      const min = loose.reduce((a, i) => a + need[i].min, 0);
      const extra = loose.reduce(
        (a, i) => a + Math.max(0, need[i].natural - need[i].min),
        0,
      );
      for (const i of loose) {
        const share =
          extra > 0
            ? Math.max(0, need[i].natural - need[i].min) / extra
            : need[i].natural / (wish || 1);
        w[i] = need[i].min + (left - min) * share;
      }
      return w;
    }
    // Too tight: everyone shrinks alike.
    const all = cols.map((_, i) => Math.max(w[i], need[i].min));
    const sum = all.reduce((a, x) => a + x, 0);
    return all.map((x) => (x * total) / sum);
  }

  /** The words of a line, or the line as one. */
  private parts(line: Char<Style>[], words: boolean): Char<Style>[][] {
    if (!words) return [line];
    const out: Char<Style>[][] = [[]];
    for (const c of line) {
      if (c.c === ' ') out.push([]);
      else out[out.length - 1].push(c);
    }
    return out;
  }

  private static lines(c: GridCell | undefined): Line[] {
    if (c === null || c === undefined) return [];
    return typeof c === 'object' && 'lines' in c ? c.lines : [c];
  }

  async grid(
    cols: GridColumn[],
    rows: GridCell[][],
    o: { foot?: GridFoot[]; empty?: string; zebra?: boolean } = {},
  ): Promise<void> {
    const { th, td, side, rule } = this.s;
    const foot = rows.length > 0 ? (o.foot ?? []) : [];
    const w = this.columns(cols, rows, foot);
    const from = w.map((_, i) => w.slice(0, i).reduce((a, x) => a + x, 0));
    const zebra = o.zebra ?? true;

    const head = cols.map((c, i) =>
      this.fit(
        [{ line: c.label, size: th.size, color: '#ffffff', lead: th.lead }],
        w[i] - 2 * th.padX * PX,
      ),
    );
    const headH =
      Math.max(...head.map((l) => Paper.height(l))) + 2 * th.padY * PX;
    const drawHead = (): void => {
      this.fill(side, this.y, this.inner, headH, INK);
      head.forEach((l, i) =>
        this.put(
          l,
          this.left(from[i], w[i]) + th.padX * PX,
          this.y + (headH - Paper.height(l)) / 2,
          w[i] - 2 * th.padX * PX,
          cols[i].align === 'center' ? 'center' : 'start',
        ),
      );
      this.y += headH;
    };
    const cell = (c: GridCell | undefined, width: number): Fitted[] =>
      this.fit(
        Paper.lines(c).map((line) => ({
          line,
          size: td.size,
          color: TEXT,
          lead: td.lead,
        })),
        width - 2 * td.padX * PX,
      );
    const pad = 2 * td.padY * PX;
    const tallest = this.end - this.s.top - headH - pad;

    this.texts.push(cols.map((c) => c.label).join(' | '));
    this.room(headH + td.size * td.lead * PX + pad);
    drawHead();
    let shade = 0;
    const draw = (
      cells: Array<{ lines: Fitted[]; from: number; w: number; align?: Align }>,
      top: boolean,
    ): void => {
      const h =
        Math.max(
          td.size * td.lead * PX,
          ...cells.map((c) => Paper.height(c.lines)),
        ) + pad;
      if (!this.room(h)) drawHead();
      if (zebra && shade % 2 === 1)
        this.fill(side, this.y, this.inner, h, ZEBRA);
      shade += 1;
      if (top) this.rule(this.y, rule, INK);
      for (const c of cells)
        this.put(
          c.lines,
          this.left(c.from, c.w) + td.padX * PX,
          this.y + td.padY * PX,
          c.w - 2 * td.padX * PX,
          c.align,
        );
      this.y += h;
      if (!top) this.rule(this.y, 1, '#dddddd');
    };

    for (const [n, r] of rows.entries()) {
      this.texts.push(
        cols
          .map((_, i) =>
            Paper.lines(r[i])
              .map((l) =>
                (Array.isArray(l) ? l : [l])
                  .map((x) => (typeof x === 'string' ? x : x.t))
                  .join(''),
              )
              .join(' '),
          )
          .map(plain)
          .join(' | '),
      );
      let cells = cols.map((c, i) => ({
        lines: cell(r[i], w[i]),
        from: from[i],
        w: w[i],
        align: c.align,
      }));
      // A cell taller than a page goes on in a second row.
      while (cells.some((c) => Paper.height(c.lines) > tallest)) {
        const fits = Math.floor(tallest / (td.size * td.lead * PX));
        draw(
          cells.map((c) => ({ ...c, lines: c.lines.slice(0, fits) })),
          false,
        );
        cells = cells.map((c) => ({ ...c, lines: c.lines.slice(fits) }));
      }
      // The totals never stand alone on a page: the last row goes with them.
      if (n === rows.length - 1 && foot.length > 0) {
        const own = Math.max(...cells.map((c) => Paper.height(c.lines))) + pad;
        const under = foot.length * (td.size * td.lead * PX + pad);
        if (
          own + under + headH < this.end - this.s.top &&
          !this.room(own + under)
        )
          drawHead();
      }
      draw(cells, false);
      if (n % 100 === 99) await breathe();
    }
    if (rows.length === 0 && o.empty) {
      this.texts.push(o.empty);
      draw(
        [
          {
            lines: cell({ lines: [{ t: o.empty, muted: true }] }, this.inner),
            from: 0,
            w: this.inner,
            align: 'center',
          },
        ],
        false,
      );
    }
    for (const f of foot) {
      f.cells.forEach((c) => Paper.lines(c).forEach((l) => this.say(l)));
      draw(
        f.cells.map((c, i) => {
          const at = i === 0 ? 0 : f.span + i - 1;
          const wide =
            i === 0 ? w.slice(0, f.span).reduce((a, x) => a + x, 0) : w[at];
          return {
            lines: cell(c, wide),
            from: from[at],
            w: wide,
            align: i === 0 ? undefined : cols[at].align,
          };
        }),
        true,
      );
    }
  }

  /** The stamp and the three signatures at the foot of the last page. */
  signatures(company: string, agent: string, receiver: string): void {
    const y = 287 * MM;
    // Never over the table.
    if (this.y > 270 * MM) this.newPage();
    [company, agent, receiver].forEach((t) => this.texts.push(t));
    const line = (t: string, x: number, align: Align): void =>
      this.put(
        this.fit([{ line: t, size: 12, color: TEXT, lead: 1.4 }], 200),
        x,
        y,
        60 * MM,
        align,
      );
    const cx = 42 * MM;
    const cy = 281 * MM;
    const [w, h] = [44 * MM, 11 * MM];
    this.doc.save().rotate(-6, { origin: [cx, cy] });
    this.doc
      .lineWidth(1)
      .strokeColor('#2962fb')
      .rect(cx - w / 2, cy - h / 2, w, h)
      .stroke();
    this.doc.image(this.logo, cx - w / 2 + 6, cy - h / 2 + 4, {
      fit: [w - 12, h - 8],
      align: 'center',
      valign: 'center',
    });
    this.doc.restore();
    line(company, 13 * MM, 'start');
    line(agent, 75 * MM, 'center');
    line(receiver, 137 * MM, 'end');
  }

  // ── Around the page ───────────────────────────────────────────────────────

  private header(): void {
    const { edge, side } = this.s;
    const logoH = (this.o.compact ? 8.5 : 9) * MM;
    const logoW = (logoH * this.logo.width) / this.logo.height;
    this.doc.image(this.logo, this.left(0, logoW), edge, { height: logoH });
    const text = (
      t: string,
      size: number,
      color: string,
      centre: number,
      align: Align,
    ): void => {
      const l = this.fit([{ line: t, size, color, lead: 1 }], this.inner);
      this.put(l, side, centre - l[0].h / 2, this.inner, align);
    };
    text(this.o.name, this.s.name, '#555555', edge + logoH + 7.5, 'start');
    text(ltr(this.o.ref), this.s.ref, TEXT, edge + 15, 'end');
    text(this.o.issued, this.s.issued, '#555555', edge + 28, 'end');
    this.rule(edge + logoH + 15.5, 2, INK);
  }

  private foot(n: number): void {
    const f = this.o.footer;
    if (!f) return;
    const y = this.h - this.s.edge - 14;
    this.rule(y, 1, '#bbbbbb');
    const put = (t: string, align: Align): void =>
      this.put(
        this.fit(
          [{ line: t, size: this.s.foot, color: LABEL, lead: 1.6 }],
          this.inner,
        ),
        this.s.side,
        y + 3,
        this.inner,
        align,
      );
    put(f.text, 'start');
    put(f.page(n, this.pages), 'end');
  }

  save(): Promise<Buffer> {
    for (let i = 0; i < this.pages; i += 1) {
      this.doc.switchToPage(i);
      this.header();
      this.foot(i + 1);
    }
    this.doc.end();
    return this.out;
  }
}
