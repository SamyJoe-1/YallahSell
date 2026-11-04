/**
 * /export → /parse round trip. No test runner — `node test/parse-roundtrip.test.mjs`.
 *
 * Guards the bug where our OWN branded template (logo band of styled-but-empty
 * rows above the header) could not be uploaded back: the parser took the blank
 * row 1 as the header and the import refused the file. Also: leading blank
 * lines in a CSV, and row numbers that stay true to the file.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const PORT = 4500 + Math.floor(Math.random() * 300);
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

const parse = async (bytes, format) => {
  const r = await fetch(`${base}/parse?format=${format}`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: bytes,
  });
  return { status: r.status, json: await r.json() };
};

try {
  await waitUp();

  const sheet = (totals) =>
    fetch(`${base}/export`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        filename: 'template.xlsx',
        ...(totals === undefined ? {} : { totals }),
        columns: [
          { key: 'product', label: 'Product SKU *' },
          { key: 'name', label: 'Customer name *' },
          { key: 'mobile', label: 'Mobile *' },
          { key: 'quantity', label: 'Quantity *', type: 'number' },
        ],
        rows: [
          { product: 'SKU-1001', name: 'Ahmed', mobile: '0501234567', quantity: '2' },
          { product: 'SKU-2004', name: 'Ahmed', mobile: '0501234567', quantity: '1' },
        ],
      }),
    }).then(async (r) => {
      assert.equal(r.status, 200);
      return Buffer.from(await r.arrayBuffer());
    });

  // 1. The branded import template (totals: false, as the API asks for it)
  //    parses back to exactly its own headers and example rows.
  const x = await parse(await sheet(false), 'xlsx');
  assert.equal(x.status, 200, JSON.stringify(x.json));
  assert.deepEqual(x.json.headers, ['Product SKU *', 'Customer name *', 'Mobile *', 'Quantity *']);
  assert.equal(x.json.totalRows, 2, 'both example rows come back');
  assert.equal(x.json.rows[0].cells[0], 'SKU-1001');
  assert.equal(x.json.rows[0].cells[2], '0501234567', 'leading zero kept');
  assert.ok(x.json.rows[0].sheetRow > 2, `row number counts the logo band (got ${x.json.rows[0].sheetRow})`);
  assert.ok(!x.json.rows.some((r) => r.cells[0] === 'Total'), 'no Total row in the template');

  // 1b. Every other export is unchanged: totals row still there by default.
  const withTotals = await parse(await sheet(undefined), 'xlsx');
  assert.equal(withTotals.json.rows.at(-1).cells[0], 'Total', 'default export keeps its totals row');
  assert.equal(withTotals.json.rows.at(-1).cells[3], '3', 'and it still sums (2 + 1)');

  // 2. CSV with blank lines above the header; row numbers stay true to the file.
  const csv = Buffer.from('\n\nsku,qty\nA-1,2\n,\nB-2,3\n');
  const c = await parse(csv, 'csv');
  assert.equal(c.status, 200, JSON.stringify(c.json));
  assert.deepEqual(c.json.headers, ['sku', 'qty']);
  assert.deepEqual(c.json.rows.map((r) => r.sheetRow), [4, 6], 'blank padding skipped, real line numbers kept');

  // 3. A file that is nothing but blank rows is still "empty", not a crash.
  const blank = await parse(Buffer.from('\n\n,,\n'), 'csv');
  assert.equal(blank.status, 400);

  console.log('PASS: export → parse round trip (branded template, CSV padding, row numbers)');
} catch (err) {
  console.error('FAIL:', err.message ?? err);
  process.exitCode = 1;
} finally {
  proc.kill();
}
