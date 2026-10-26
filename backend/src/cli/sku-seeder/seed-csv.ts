export interface SeedRow {
  /** 1-based line in the CSV (header = line 1) — what the report quotes back. */
  line: number;
  productId: number;
  /** Drop-shipping stock ("mega deal"). */
  megaStock: number;
  /** Services stock for merchant #132 ("clickshare"). */
  clickshareStock: number;
  original: string;
  clickshareSku: string;
  megaDealSku: string;
}

/** Minimal RFC-4180 line splitter (quotes + doubled quotes). */
function splitLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function intField(raw: string, what: string, line: number): number {
  const v = raw.trim();
  if (!/^\d+$/.test(v)) throw new Error(`CSV line ${line}: ${what} "${raw}" is not a non-negative integer.`);
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n > 2_000_000_000) throw new Error(`CSV line ${line}: ${what} "${raw}" is out of range.`);
  return n;
}

/** Strict: any malformed line aborts the whole run before anything is touched. */
export function parseSeedCsv(text: string): SeedRow[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const header = splitLine(lines[0] ?? '').map((h) => h.trim().toLowerCase());
  if (header[0] !== 'product_id' || header.length < 6) {
    throw new Error('CSV header must start with product_id,mega_deal_stock,clickshare_stock,Original,ClickShare new SKU,Mega Deal SKU.');
  }
  const rows: SeedRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '') continue;
    const f = splitLine(lines[i]);
    const line = i + 1;
    if (f.length !== 6) throw new Error(`CSV line ${line}: expected 6 columns, found ${f.length}.`);
    rows.push({
      line,
      productId: intField(f[0], 'product_id', line),
      megaStock: intField(f[1], 'mega_deal_stock', line),
      clickshareStock: intField(f[2], 'clickshare_stock', line),
      original: f[3].trim(),
      clickshareSku: f[4].trim(),
      megaDealSku: f[5].trim(),
    });
  }
  if (rows.length === 0) throw new Error('CSV has no data rows.');
  return rows;
}

/** UTF-8 when valid, otherwise Windows-1252 (what Excel on Windows writes). */
export function decodeCsvBuffer(buf: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1252').decode(buf);
  }
}
