/**
 * Throughput bench for the bulk importer.
 *
 * The whole feature was specified around one number: "a 2,000-row sheet fully
 * imported in a few seconds and even less." This measures that against the live
 * stack, end to end — plan + every chunk — and prints the per-phase split so a
 * regression can be located rather than merely noticed.
 *
 * It writes REAL ORDERS and deletes them again. Pass --keep to look at them.
 *
 *   node scripts/order-import-bench.mjs [rows] [--keep]
 */
import { q } from './db-query.mjs';

const API = process.env.SMOKE_API ?? 'http://localhost:4000/graphql';
const EMAIL = process.env.SMOKE_EMAIL ?? 'admin@clickshare.store';
const PASSWORD = process.env.SMOKE_PASSWORD ?? 'Admin@12345';
const KEEP = process.argv.includes('--keep');
const ROWS = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 2000);

/** Mirrors IMPORT_CHUNK_ROWS / the wizard's own chunker. */
const CHUNK_ROWS = 500;

/** `+966 5998xxxxx` — real-shaped, unissued range, one LIKE cleans it up. */
const PREFIX = '9665998';
const phone = (n) => PREFIX + String(n).padStart(5, '0');

let token = null;

async function gql(query, variables = {}) {
  const res = await fetch(API, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(json.errors.map((e) => e.message).join(' | '));
  return json.data;
}

const ms = (t) => `${Math.round(t)}ms`;

async function main() {
  const login = await gql(
    `mutation Login($input: LoginInput!) {
       login(input: $input) { status payload { tokens { accessToken } } }
     }`,
    { input: { identifier: EMAIL, password: PASSWORD } },
  );
  if (login.login.status !== 'AUTHENTICATED') {
    console.log('cannot sign in headlessly');
    process.exit(1);
  }
  token = login.login.payload.tokens.accessToken;

  const sku = q(
    `SELECT l.code, s.country_id FROM product_skus s JOIN sku_list l ON l.id = s.sku_list_id
      WHERE s.sale_type='dropshipping' AND s.merchant_key=0 AND s.active=1
        AND s.deleted_at IS NULL AND s.trader_price IS NOT NULL LIMIT 1`,
    { table: false },
  ).trim().split('\t');
  const SKU = sku[0];
  const COUNTRY = Number(sku[1]);

  const merchants = await gql(`query { orderMarketers(search: "") { id } }`);
  const scope = {
    type: 'drop_shipping',
    merchantId: merchants.orderMarketers[0].id,
    countryId: COUNTRY,
  };

  // Leftovers from an interrupted run would all trip the duplicate checkpoint
  // and the bench would measure the reject path instead of the write path.
  cleanup(true);

  // A realistic sheet: one in six orders carries a second product row, which is
  // what makes rows > orders and exercises the grouping.
  console.log(`\nbuilding a ${ROWS.toLocaleString()}-row sheet…`);
  const sheet = [];
  let order = 0;
  while (sheet.length < ROWS) {
    order += 1;
    const p = phone(order);
    const base = {
      product: SKU,
      name: `Bench Customer ${order}`,
      mobile: `+${p}`,
      address: `Street ${order}, Bench District`,
      codAmount: '199.00',
    };
    sheet.push({ row: sheet.length + 2, quantity: '1', ...base });
    if (order % 6 === 0 && sheet.length < ROWS) {
      sheet.push({ row: sheet.length + 2, quantity: '2', ...base });
    }
  }

  const t0 = performance.now();

  // ── plan ────────────────────────────────────────────────────────────────
  const plan = await gql(
    `mutation ($input: PlanOrderImportInput!) {
       planOrderImport(input: $input) { totalRows groupCount rows { row groupKey } }
     }`,
    {
      input: {
        scope,
        rows: sheet.map((r) => ({ row: r.row, mobile: r.mobile })),
      },
    },
  );
  const tPlan = performance.now();

  const byRow = new Map(plan.planOrderImport.rows.map((p) => [p.row, p.groupKey]));
  const groups = new Map();
  for (const r of sheet) {
    const key = byRow.get(r.row);
    (groups.get(key) ?? groups.set(key, []).get(key)).push(r);
  }
  const all = [...groups.entries()].map(([key, rows]) => ({ key, rows }));

  // ── chunk on GROUP boundaries, exactly as the wizard does ───────────────
  const chunks = [];
  let cur = [];
  let n = 0;
  for (const g of all) {
    if (cur.length && n + g.rows.length > CHUNK_ROWS) {
      chunks.push(cur);
      cur = [];
      n = 0;
    }
    cur.push(g);
    n += g.rows.length;
  }
  if (cur.length) chunks.push(cur);

  // ── write ───────────────────────────────────────────────────────────────
  const seenPhones = [];
  let created = 0;
  let skipped = 0;
  const chunkTimes = [];
  for (const chunk of chunks) {
    const c0 = performance.now();
    const res = await gql(
      `mutation ($input: ImportOrdersInput!) {
         importOrders(input: $input) { created skipped importedPhones }
       }`,
      { input: { scope, groups: chunk, seenPhones } },
    );
    chunkTimes.push(performance.now() - c0);
    created += res.importOrders.created;
    skipped += res.importOrders.skipped;
    seenPhones.push(...res.importOrders.importedPhones);
  }
  const t1 = performance.now();

  console.log(`
rows              ${plan.planOrderImport.totalRows.toLocaleString()}
orders detected   ${plan.planOrderImport.groupCount.toLocaleString()}
chunks            ${chunks.length} × ≤${CHUNK_ROWS} rows

plan              ${ms(tPlan - t0)}
write             ${ms(t1 - tPlan)}   (per chunk: ${chunkTimes.map((t) => ms(t)).join(', ')})
TOTAL             ${ms(t1 - t0)}

created           ${created.toLocaleString()}
skipped           ${skipped.toLocaleString()}
throughput        ${Math.round(created / ((t1 - t0) / 1000)).toLocaleString()} orders/sec`);

  // The claim the whole design was built around.
  const seconds = (t1 - t0) / 1000;
  console.log(
    seconds <= 5
      ? `\nPASS — ${ROWS.toLocaleString()} rows in ${seconds.toFixed(2)}s\n`
      : `\nSLOW — ${seconds.toFixed(2)}s for ${ROWS.toLocaleString()} rows\n`,
  );

  if (KEEP) console.log('--keep: rows left in place.');
  else cleanup(false);
}

function cleanup(quiet) {
  const ids = q(`SELECT id FROM orders WHERE client_phone_e164 LIKE '${PREFIX}%'`, {
    table: false,
  })
    .trim()
    .split('\n')
    .filter(Boolean);
  if (ids.length) {
    const list = ids.join(',');
    q(`DELETE FROM order_items WHERE order_id IN (${list})`);
    q(`DELETE FROM orders WHERE id IN (${list})`);
  }
  q(`DELETE FROM clients WHERE phone_e164 LIKE '${PREFIX}%'`);
  if (!quiet) console.log(`cleaned up ${ids.length} order(s)`);
}

main().catch((e) => {
  console.error('bench crashed:', e.message);
  process.exit(1);
});
