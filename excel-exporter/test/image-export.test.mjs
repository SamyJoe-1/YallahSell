/**
 * Exporter image-column smoke test. No test runner — `node test/image-export.test.mjs`.
 *
 * A `type: 'image'` column becomes an inline `=IMAGE("<url>", 1)` formula:
 *   • a real http(s) URL → an IMAGE() formula cell;
 *   • a null / empty / non-URL value → an empty cell, never a broken formula;
 *   • a `"` in the URL is encoded so the formula string cannot break out;
 *   • text/number/date columns in the same sheet are unaffected;
 *   • it all runs through the ONE streaming path — no row cap, no 400.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';

const here = dirname(fileURLToPath(import.meta.url));
const PORT = 4200 + Math.floor(Math.random() * 300);

const proc = spawn(process.execPath, [join(here, '..', 'index.js')], {
  env: { ...process.env, PORT: String(PORT), EXPORT_HOST: '127.0.0.1' },
  stdio: 'inherit',
});
const base = `http://127.0.0.1:${PORT}`;

async function waitUp() {
  for (let i = 0; i < 50; i += 1) {
    try {
      if ((await fetch(`${base}/health`)).ok) return;
    } catch {
      /* not yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('exporter did not start');
}

const post = (body) =>
  fetch(`${base}/export`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

async function load(buf) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(buf));
  return wb.worksheets[0];
}

try {
  await waitUp();

  // ── image column → IMAGE() formula, bad values → empty ──────────────────────
  const res = await post({
    filename: 'img.xlsx',
    columns: [
      { key: 'id', label: 'ID', type: 'number' },
      { key: 'pic', label: 'Thumbnail', type: 'image' },
      { key: 'name', label: 'Name' },
    ],
    rows: [
      { id: 1, pic: 'https://cdn.example.com/a.png', name: 'ok' },
      { id: 2, pic: 'https://x/te"st.png', name: 'quote' },
      { id: 3, pic: null, name: 'null' },
      { id: 4, pic: 'not-a-url', name: 'garbage' },
      { id: 5, pic: '', name: 'empty' },
    ],
  });
  assert.equal(res.status, 200);
  const ws = await load(await res.arrayBuffer());

  const picCell = (r) => ws.getRow(r).getCell(2).value;
  assert.deepEqual(picCell(2), {
    formula: 'IMAGE("https://cdn.example.com/a.png", 1)',
  });
  assert.equal(
    picCell(3).formula,
    'IMAGE("https://x/te%22st.png", 1)',
    'a double-quote in the URL is encoded, not left to break the formula',
  );
  for (const r of [4, 5, 6]) {
    const v = picCell(r);
    assert.ok(v === null || v === undefined || v === '', `row ${r} pic is empty`);
  }
  // neighbouring columns untouched
  assert.equal(ws.getRow(2).getCell(1).value, 1);
  assert.equal(ws.getRow(2).getCell(3).value, 'ok');
  // image sheets get tall rows
  assert.equal(ws.getRow(2).height, 74);
  console.log('✓ image column → IMAGE() formula, bad values empty, rows sized');

  // ── no row cap: 30k rows with an image column still 200 ─────────────────────
  const big = await post({
    filename: 'big.xlsx',
    columns: [
      { key: 'id', label: 'ID', type: 'number' },
      { key: 'pic', label: 'P', type: 'image' },
    ],
    rows: Array.from({ length: 30_000 }, (_, i) => ({
      id: i,
      pic: `https://cdn.example.com/${i}.png`,
    })),
  });
  assert.equal(big.status, 200, '30k-row image export is NOT capped');
  const bigWs = await load(await big.arrayBuffer());
  assert.equal(bigWs.actualRowCount, 30_001);
  assert.equal(
    bigWs.getRow(2).getCell(2).value.formula,
    'IMAGE("https://cdn.example.com/0.png", 1)',
  );
  console.log('✓ 30k rows with images: no cap, generated fine');

  // ── text-only export unchanged ─────────────────────────────────────────────
  const txt = await post({
    filename: 't.xlsx',
    columns: [
      { key: 'id', label: 'ID', type: 'number' },
      { key: 'name', label: 'Name' },
    ],
    rows: [
      { id: 1, name: 'a' },
      { id: 2, name: 'b' },
    ],
  });
  assert.equal(txt.status, 200);
  const tws = await load(await txt.arrayBuffer());
  assert.equal(tws.actualRowCount, 3);
  assert.notEqual(tws.getRow(2).height, 74, 'no forced tall rows without images');
  console.log('✓ text-only export unaffected');

  console.log('\nALL PASS');
  process.exitCode = 0;
} catch (err) {
  console.error('\nFAIL:', err);
  process.exitCode = 1;
} finally {
  proc.kill();
}
