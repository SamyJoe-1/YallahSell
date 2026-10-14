/**
 * End-to-end smoke test for order INTAKE (029) — the create form and the bulk
 * importer — against a LIVE dev server.
 *
 * WHY THIS EXISTS
 * ───────────────
 * "It compiles" says nothing about whether the duplicate checkpoint fires,
 * whether a repeat row merges into one order instead of two, whether a phone
 * pasted as "00966…" lands on the same customer as "05…", or whether the
 * workbook the operator downloads can be read back by the parser that made it.
 * Every one of those is a round trip through MySQL, the exporter service and
 * the phone normaliser, and none of them is reachable from a unit test.
 *
 * It is DESTRUCTIVE — it creates real orders — so everything it writes is
 * tagged and removed at the end. Pass --keep to leave the rows in place and
 * look at them in the dashboard.
 *
 *   node scripts/order-intake-smoke.mjs [--keep]
 *
 * Requires: the API on :4000 and the exporter on :4010.
 */
import { q } from './db-query.mjs';

const API = process.env.SMOKE_API ?? 'http://localhost:4000/graphql';
const REST = API.replace(/\/graphql\/?$/, '');
const EMAIL = process.env.SMOKE_EMAIL ?? 'admin@clickshare.store';
const PASSWORD = process.env.SMOKE_PASSWORD ?? 'Admin@12345';
const KEEP = process.argv.includes('--keep');

/**
 * Every phone this test invents is `+966 5999 xxxxx` — a REAL-SHAPED Saudi
 * mobile (9 subscriber digits after the country code), in a range that is not
 * issued, so it cannot collide with a live customer and cleanup finds them all
 * with one LIKE.
 *
 * The shape matters: `normalisePhone` enforces a per-country length, so a
 * short fake number is REJECTED and the test would then be asserting against
 * the rejection path while believing it was testing grouping. That is exactly
 * what the first run of this file did.
 */
const DIAL = '966';
const NATIONAL_PREFIX = '5999';
const PHONE_PREFIX = DIAL + NATIONAL_PREFIX;
/** `+966 5999xxxxx` — the country code plus a 9-digit national number. */
const phone = (suffix) => DIAL + NATIONAL_PREFIX + String(suffix).padStart(5, '0');

let token = null;
let failures = 0;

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

function check(label, condition, detail = '') {
  if (condition) console.log(`  ok    ${label}`);
  else {
    failures += 1;
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

/**
 * Database assertions go through the `mysql` CLI, not through Prisma.
 *
 * That is `db-query.mjs`'s whole reason for existing, and it applies double
 * here: an API that returns a plausible answer while writing the wrong row is
 * exactly the failure a black-box test cannot see, and reading it back through
 * the SAME client the code under test uses is that client agreeing with itself.
 * This is an independent witness.
 *
 * Returns an array of objects keyed by the column names you pass.
 */
function rows(sql, columns) {
  const out = q(sql, { table: false }).trim();
  if (!out) return [];
  return out.split('\n').map((line) => {
    const cells = line.split('\t');
    const row = {};
    columns.forEach((c, i) => {
      // The CLI prints SQL NULL as the literal "NULL", and half the assertions
      // below turn on `=== null`, so the distinction has to survive the pipe.
      row[c] = cells[i] === 'NULL' ? null : cells[i];
    });
    return row;
  });
}

async function main() {
  // ── 1. sign in ───────────────────────────────────────────────────────────
  console.log('\nsign in');
  {
    const data = await gql(
      `mutation Login($input: LoginInput!) {
         login(input: $input) { status payload { tokens { accessToken } } }
       }`,
      { input: { identifier: EMAIL, password: PASSWORD } },
    );
    if (data.login.status !== 'AUTHENTICATED') {
      console.log(`  login returned ${data.login.status} — cannot continue headlessly`);
      process.exit(1);
    }
    token = data.login.payload.tokens.accessToken;
    check('got an access token', Boolean(token));
  }

  // ── 2. find a real drop-shipping SKU to import against ───────────────────
  //
  // The importer matches on (code, sale_type, merchant_key, country, active,
  // priced). Inventing a code would only ever exercise the "unknown SKU" path,
  // so a real one is read straight out of the catalogue.
  console.log('\ncatalogue');
  const sku = rows(
    `SELECT l.code, s.country_id FROM product_skus s JOIN sku_list l ON l.id = s.sku_list_id
      WHERE s.sale_type = 'dropshipping' AND s.merchant_key = 0
        AND s.active = 1 AND s.deleted_at IS NULL AND s.trader_price IS NOT NULL
      LIMIT 1`,
    ['code', 'country_id'],
  );
  if (!sku.length) {
    console.log('  no priced drop-shipping SKU in this database — cannot continue');
    process.exit(1);
  }
  const SKU = sku[0].code;
  const COUNTRY = Number(sku[0].country_id);
  console.log(`  using SKU ${SKU} in country ${COUNTRY}`);

  const merchants = await gql(`query { orderMarketers(search: "") { id label } }`);
  check('marketer picker returns accounts', merchants.orderMarketers.length > 0);
  const MERCHANT = merchants.orderMarketers[0].id;

  const scope = { type: 'drop_shipping', merchantId: MERCHANT, countryId: COUNTRY };

  // ── 3. fee profiles ──────────────────────────────────────────────────────
  console.log('\nfee profiles');
  {
    const drop = await gql(
      `query ($t: OrderType!, $c: Int!) { orderFeeProfiles(type: $t, countryId: $c) { id name } }`,
      { t: 'drop_shipping', c: COUNTRY },
    );
    // ck_orders_dropship: drop-shipping is billed by us and takes NO profile.
    check('drop_shipping offers no profile', drop.orderFeeProfiles.length === 0);

    const cc = await gql(
      `query ($t: OrderType!, $c: Int!) { orderFeeProfiles(type: $t, countryId: $c) { id name } }`,
      { t: 'call_center', c: COUNTRY },
    );
    console.log(`  call_center profiles available: ${cc.orderFeeProfiles.length}`);
  }

  // ── 4. the template round-trips through its own parser ───────────────────
  //
  // The strongest single assertion in this file: the workbook the operator
  // downloads is read back by the endpoint that reads THEIR workbook, and its
  // headings auto-map. If the template and the parser ever drift, this fails.
  console.log('\ntemplate');
  const declared = (
    await gql(`query { orderImportColumns { key label required aliases } }`)
  ).orderImportColumns;
  check('the column list is published', declared.length > 0);
  {
    const res = await fetch(`${REST}/orders/import/template`, {
      headers: { authorization: `Bearer ${token}` },
    });
    check('template downloads', res.ok, `status ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    check('template is a real workbook', bytes.length > 2000 && bytes[0] === 0x50);

    const back = await fetch(
      `${REST}/orders/import/parse?name=template.xlsx`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/octet-stream',
        },
        body: bytes,
      },
    );
    const parsed = await back.json();
    check('template parses back', back.ok, JSON.stringify(parsed).slice(0, 200));
    // Compared against `orderImportColumns` rather than a hardcoded number:
    // the POINT of this assertion is that the template and the published
    // column list are the same list, and a literal here would only be a third
    // copy to keep in sync.
    check(
      'the template is exactly the published column list',
      parsed.headers?.length === declared.length,
      `template ${parsed.headers?.length} vs declared ${declared.length}`,
    );
    check(
      'and in the same order, required first',
      declared.every(
        (c, i) => (parsed.headers[i] ?? '').replace(/ \*$/, '') === c.label,
      ),
      JSON.stringify(parsed.headers),
    );
    // No phantom trailing column: `sheet.columnCount` in ExcelJS is the widest
    // extent Excel has ever TOUCHED, not the width of the data, so a
    // formatted-then-cleared cell would otherwise hand the mapping step unnamed
    // empty columns for the operator to scroll past.
    check(
      'no unnamed trailing columns',
      parsed.headers.every((h) => h.trim() !== ''),
      JSON.stringify(parsed.headers),
    );
    check(
      'template carries example rows',
      parsed.rows?.length === 5,
      `got ${parsed.rows?.length}`,
    );
    // Excel would have eaten this leading zero if the parser returned numbers.
    const mobileCol = parsed.headers.findIndex((h) => /mobile/i.test(h));
    check(
      'a leading trunk zero survives the round trip',
      parsed.rows[0].cells[mobileCol] === '0501234567',
      parsed.rows[0].cells[mobileCol],
    );
  }

  // ── 5. plan: grouping and phone normalisation ────────────────────────────
  console.log('\nplan');
  // A run-unique pair, so two runs in the same minute cannot trip each other's
  // duplicate checkpoint.
  const stamp = Number(Date.now().toString().slice(-4));
  const P1 = phone(stamp);
  const P2 = phone((stamp + 1) % 100000);
  {
    const plan = await gql(
      `mutation ($input: PlanOrderImportInput!) {
         planOrderImport(input: $input) { totalRows groupCount rows { row groupKey phoneE164 error } }
       }`,
      {
        input: {
          scope,
          rows: [
            // Same human, three notations. Must collapse to ONE group.
            { row: 2, mobile: `+${P1}` },
            { row: 3, mobile: `00${P1}` },
            { row: 4, mobile: `0${P1.slice(DIAL.length)}` },
            // Same human again, but with an explicit reference — a SECOND order.
            { row: 5, mobile: `+${P1}`, reference: 'SMOKE-B' },
            // A different human.
            { row: 6, mobile: `+${P2}` },
            { row: 7, mobile: 'not a phone at all' },
          ],
        },
      },
    );
    const p = plan.planOrderImport;
    const keyFor = (row) => p.rows.find((r) => r.row === row)?.groupKey;

    check('all six rows planned', p.totalRows === 6, String(p.totalRows));
    check(
      '+966…, 00966… and 05… are ONE order',
      keyFor(2) === keyFor(3) && keyFor(3) === keyFor(4),
      `${keyFor(2)} / ${keyFor(3)} / ${keyFor(4)}`,
    );
    check(
      'an explicit reference splits the same phone into its own order',
      keyFor(5) !== keyFor(2),
      `${keyFor(5)} vs ${keyFor(2)}`,
    );
    check('a different phone is a different order', keyFor(6) !== keyFor(2));
    check(
      'an unreadable phone is reported, not merged',
      Boolean(p.rows.find((r) => r.row === 7)?.error),
    );
    check('group count is 4', p.groupCount === 4, String(p.groupCount));
  }

  // ── 6. import ────────────────────────────────────────────────────────────
  console.log('\nimport');
  const base = {
    name: 'Smoke Test Customer',
    address: 'Somewhere in the test suite',
    codAmount: '250.00',
  };
  let firstRef = null;
  {
    const res = await gql(
      `mutation ($input: ImportOrdersInput!) {
         importOrders(input: $input) {
           created skipped importedPhones
           outcomes { row ok reason message reference orderId }
         }
       }`,
      {
        input: {
          scope,
          groups: [
            {
              // One order, TWO product rows — the repeat-row rule.
              key: `p:${P1}`,
              rows: [
                { row: 2, product: SKU, mobile: `+${P1}`, quantity: '2', ...base },
                { row: 3, product: SKU, mobile: `0${P1.slice(DIAL.length)}`, quantity: '3', ...base },
              ],
            },
            // Every skip reason we can trigger without touching the catalogue.
            {
              key: `p:${P2}`,
              rows: [
                { row: 4, product: 'NO-SUCH-SKU-XYZ', mobile: `+${P2}`, quantity: '1', ...base },
              ],
            },
            {
              key: 'p:missing',
              rows: [
                { row: 5, product: SKU, mobile: `+${phone(88)}`, quantity: '1', name: '', address: 'x', codAmount: '10' },
              ],
            },
            {
              key: 'p:badqty',
              rows: [
                { row: 6, product: SKU, mobile: `+${phone(77)}`, quantity: '0', ...base },
              ],
            },
            {
              key: 'p:badcod',
              rows: [
                { row: 7, product: SKU, mobile: `+${phone(66)}`, quantity: '1', ...base, codAmount: 'free' },
              ],
            },
          ],
          seenPhones: [],
        },
      },
    );
    const r = res.importOrders;
    const at = (row) => r.outcomes.find((o) => o.row === row);

    check('one order created', r.created === 1, String(r.created));
    check('four skipped', r.skipped === 4, String(r.skipped));
    check('unknown SKU is named as such', at(4)?.reason === 'unknown_sku', at(4)?.reason);
    check('a blank required cell is named', at(5)?.reason === 'missing_field', at(5)?.message);
    check('quantity 0 is refused', at(6)?.reason === 'invalid_quantity', at(6)?.reason);
    check('a non-numeric COD is refused', at(7)?.reason === 'invalid_cod', at(7)?.reason);
    check('the created order carries a reference', Boolean(at(2)?.reference));
    firstRef = at(2)?.reference;

    // The repeat row must have MERGED into one line of 5, not two lines —
    // uq_items_line permits one primary row per SKU.
    const order = rows(
      `SELECT o.id, o.primary_total, o.final_total, o.grand_total, o.status,
              o.stock_applied_at, COUNT(i.id), SUM(i.qty)
         FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
        WHERE o.reference = '${firstRef}' GROUP BY o.id`,
      ['id', 'primary_total', 'final_total', 'grand_total', 'status',
       'stock_applied_at', 'lines', 'units'],
    );
    const o = order[0];
    check('the two product rows merged into ONE line', Number(o.lines) === 1, `${o.lines} lines`);
    check('quantities summed to 5', Number(o.units) === 5, `${o.units} units`);
    check('COD landed on primary_total', String(o.primary_total) === '250.00', String(o.primary_total));
    check('COD landed on final_total too', String(o.final_total) === '250.00', String(o.final_total));
    check('grand_total equals the COD', String(o.grand_total) === '250.00', String(o.grand_total));
    check('order is born pending', o.status === 'pending', o.status);
    // ▲ THE RULING: a new order moves NO stock, whatever its type.
    check('NO stock was applied', o.stock_applied_at === null, String(o.stock_applied_at));
    const moves = rows(
      `SELECT COUNT(*) FROM order_stock_moves WHERE order_id = ${o.id}`,
      ['n'],
    );
    check('no stock ledger rows at all', Number(moves[0].n) === 0, String(moves[0].n));
  }

  // ── 7. the duplicate checkpoint ──────────────────────────────────────────
  //
  // The order created above is `pending`, so `open_phone_key` now holds its
  // phone and the index carries it. Re-importing the same customer must be
  // refused by name.
  console.log('\nduplicate checkpoint');
  {
    const res = await gql(
      `mutation ($input: ImportOrdersInput!) {
         importOrders(input: $input) {
           created skipped outcomes { row ok reason message }
         }
       }`,
      {
        input: {
          scope,
          groups: [
            {
              key: `p:${P1}`,
              rows: [{ row: 2, product: SKU, mobile: `+${P1}`, quantity: '1', ...base }],
            },
          ],
          seenPhones: [],
        },
      },
    );
    const o = res.importOrders.outcomes[0];
    check('a repeat customer is refused', res.importOrders.created === 0);
    check('and the reason names the open order', o?.reason === 'duplicate_open_order', o?.message);
    check('the existing reference is quoted back', (o?.message ?? '').includes(firstRef));
  }

  // ── 8. in-file duplicates across a chunk boundary ────────────────────────
  console.log('\nin-file duplicates');
  {
    const P3 = phone(55);
    const res = await gql(
      `mutation ($input: ImportOrdersInput!) {
         importOrders(input: $input) { created skipped outcomes { row reason } }
       }`,
      {
        input: {
          scope,
          groups: [
            { key: 'a', rows: [{ row: 10, product: SKU, mobile: `+${P3}`, quantity: '1', ...base }] },
            // Same phone, different group key — the "two references, one
            // customer" case. The second must be reported, not created.
            { key: 'b', rows: [{ row: 11, product: SKU, mobile: `+${P3}`, quantity: '1', ...base }] },
          ],
          seenPhones: [],
        },
      },
    );
    const second = res.importOrders.outcomes.find((o) => o.row === 11);
    check('the first of a pair is created', res.importOrders.created === 1);
    check('the second is flagged in-file', second?.reason === 'duplicate_in_file', second?.reason);
  }

  // ── 9. the report builds ─────────────────────────────────────────────────
  console.log('\nreport');
  {
    const res = await fetch(`${REST}/orders/import/report`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        rows: [
          {
            row: 2, status: 'Imported', reference: firstRef ?? 'X',
            clientName: 'Smoke', phone: `+${P1}`, products: 'SKU',
            reason: '', detail: '',
          },
          {
            row: 4, status: 'Skipped', reference: '', clientName: 'Smoke',
            phone: `+${P2}`, products: 'NO-SUCH-SKU-XYZ',
            reason: 'unknown_sku', detail: 'No such SKU: NO-SUCH-SKU-XYZ',
          },
        ],
      }),
    });
    check('report downloads', res.ok, `status ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    check('report is a real workbook', buf.length > 2000 && buf[0] === 0x50);
  }

  // ── 10. the single-order create path ─────────────────────────────────────
  console.log('\ncreate one order');
  {
    const created = await gql(
      `mutation ($input: CreateOrderInputGql!) { createOrder(input: $input) { id reference } }`,
      {
        input: {
          type: 'drop_shipping',
          merchantId: MERCHANT,
          countryId: COUNTRY,
          clientName: 'Smoke Single',
          phoneCode: '966',
          // Pasted with a prefix the form did not choose — the server decides.
          phone: `00${phone(44)}`,
          address: 'Created by the smoke test',
        },
      },
    );
    check('createOrder returns id + reference', Boolean(created.createOrder?.reference));

    const row = rows(
      `SELECT client_phone_e164, client_phone_code, client_phone, status,
              stock_applied_at, fee_profile_id, merchant_key, client_id
         FROM orders WHERE reference = '${created.createOrder.reference}'`,
      ['client_phone_e164', 'client_phone_code', 'client_phone', 'status',
       'stock_applied_at', 'fee_profile_id', 'merchant_key', 'client_id'],
    );
    const o = row[0];
    check('the phone normalised server-side', o.client_phone_e164 === phone(44), o.client_phone_e164);
    check('the code was split out', o.client_phone_code === '966', o.client_phone_code);
    check('drop_shipping has no fee profile', o.fee_profile_id === null);
    check('drop_shipping draws on the platform pool', String(o.merchant_key) === '0');
    check('it moved no stock either', o.stock_applied_at === null);
    check('a clients row was attached', o.client_id !== null);

    // A fee profile on a drop-shipping order must be REFUSED (ck_orders_dropship).
    let refused = false;
    try {
      await gql(
        `mutation ($input: CreateOrderInputGql!) { createOrder(input: $input) { id } }`,
        {
          input: {
            type: 'drop_shipping', merchantId: MERCHANT, countryId: COUNTRY,
            feeProfileId: 1, clientName: 'X', phoneCode: '966',
            phone: phone(33),
          },
        },
      );
    } catch {
      refused = true;
    }
    check('a fee profile on drop-shipping is refused', refused);

    // And a non-drop type without one must be refused for the mirror reason.
    let refused2 = false;
    try {
      await gql(
        `mutation ($input: CreateOrderInputGql!) { createOrder(input: $input) { id } }`,
        {
          input: {
            type: 'call_center', merchantId: MERCHANT, countryId: COUNTRY,
            clientName: 'X', phoneCode: '966', phone: phone(22),
          },
        },
      );
    } catch {
      refused2 = true;
    }
    check('call_center without a fee profile is refused', refused2);
  }

  // ── cleanup ──────────────────────────────────────────────────────────────
  if (KEEP) {
    console.log('\n--keep: leaving the smoke rows in place.');
  } else {
    console.log('\ncleanup');
    const ids = rows(
      `SELECT id FROM orders WHERE client_phone_e164 LIKE '${PHONE_PREFIX}%'`,
      ['id'],
    );
    if (ids.length) {
      const list = ids.map((r) => r.id).join(',');
      q(`DELETE FROM order_items WHERE order_id IN (${list})`);
      q(`DELETE FROM orders WHERE id IN (${list})`);
    }
    q(`DELETE FROM clients WHERE phone_e164 LIKE '${PHONE_PREFIX}%'`);
    console.log(`  removed ${ids.length} order(s) and their clients`);
  }

  console.log(
    failures === 0
      ? '\nALL CHECKS PASSED\n'
      : `\n${failures} CHECK(S) FAILED\n`,
  );
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('\nsmoke crashed:', e.message);
  process.exit(1);
});
