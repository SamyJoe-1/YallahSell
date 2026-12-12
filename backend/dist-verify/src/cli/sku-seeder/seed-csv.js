"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseSeedCsv = parseSeedCsv;
exports.decodeCsvBuffer = decodeCsvBuffer;
function splitLine(line) {
    const out = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (quoted) {
            if (ch === '"' && line[i + 1] === '"') {
                cur += '"';
                i++;
            }
            else if (ch === '"') {
                quoted = false;
            }
            else {
                cur += ch;
            }
        }
        else if (ch === '"') {
            quoted = true;
        }
        else if (ch === ',') {
            out.push(cur);
            cur = '';
        }
        else {
            cur += ch;
        }
    }
    out.push(cur);
    return out;
}
function intField(raw, what, line) {
    const v = raw.trim();
    if (!/^\d+$/.test(v))
        throw new Error(`CSV line ${line}: ${what} "${raw}" is not a non-negative integer.`);
    const n = Number(v);
    if (!Number.isSafeInteger(n) || n > 2_000_000_000)
        throw new Error(`CSV line ${line}: ${what} "${raw}" is out of range.`);
    return n;
}
function parseSeedCsv(text) {
    const lines = text.replace(/^﻿/, '').split(/\r?\n/);
    const header = splitLine(lines[0] ?? '').map((h) => h.trim().toLowerCase());
    if (header[0] !== 'product_id' || header.length < 6) {
        throw new Error('CSV header must start with product_id,mega_deal_stock,clickshare_stock,Original,ClickShare new SKU,Mega Deal SKU.');
    }
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
        if (lines[i].trim() === '')
            continue;
        const f = splitLine(lines[i]);
        const line = i + 1;
        if (f.length !== 6)
            throw new Error(`CSV line ${line}: expected 6 columns, found ${f.length}.`);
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
    if (rows.length === 0)
        throw new Error('CSV has no data rows.');
    return rows;
}
function decodeCsvBuffer(buf) {
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(buf);
    }
    catch {
        return new TextDecoder('windows-1252').decode(buf);
    }
}
//# sourceMappingURL=seed-csv.js.map