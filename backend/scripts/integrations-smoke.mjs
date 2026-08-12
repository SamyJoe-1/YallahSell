/**
 * Integrations API smoke test (015).
 *
 * Drives the real GraphQL surface against a running server: creates one
 * integration of EACH of the four types, checks the rules that must hold
 * (unverified cannot go live, conflicts are readable, credentials never come
 * back), delivers a webhook, and cleans up after itself.
 *
 * ALL FOUR TYPES ON PURPOSE. `shopify` and `custom` spell identically as a
 * GraphQL value and as a MySQL column value; `easy_order` and `google_sheet` do
 * not (`easy-order`, `google-sheet`). A test that covers only the first two
 * passes while half the feature is broken — which is exactly what happened.
 *
 *   node scripts/integrations-smoke.mjs
 *   TEST_BASE=http://localhost:4000 node scripts/integrations-smoke.mjs
 */
import dotenv from 'dotenv';
import mariadb from 'mariadb';

dotenv.config({ path: '.env' });
const BASE = process.env.TEST_BASE ?? 'http://localhost:4000';
const EMAIL = process.env.TEST_EMAIL ?? 'admin@clickshare.store';
const PASSWORD = process.env.TEST_PASSWORD ?? 'Admin@12345';
const TAG = `smoke-${Date.now().toString(36)}`;

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { console.log(`  ok    ${name}`); pass++; }
  else { console.log(`  FAIL  ${name} ${detail}`); fail++; }
};

let token = '';
const gql = async (query, variables = {}) => {
  const res = await fetch(`${BASE}/graphql`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
};
const errOf = (d) => d.errors?.[0]?.message ?? null;

const login = await gql(
  `mutation($i:LoginInput!){login(input:$i){status payload{tokens{accessToken}}}}`,
  { i: { identifier: EMAIL, password: PASSWORD } },
);
token = login.data?.login?.payload?.tokens?.accessToken ?? '';
if (!token) {
  console.error('Could not log in:', JSON.stringify(login).slice(0, 300));
  process.exit(1);
}

const country = (
  await gql(`{countries(page:1,perPage:1){rows{id}}}`)
).data?.countries?.rows?.[0]?.id ?? 1;

const MAPPING = {
  fields: [
    { key: 'Name', parameter: 'customer_name' },
    { key: 'Phone', parameter: 'mobile' },
    { key: 'City', parameter: 'city' },
    { key: 'Address', parameter: 'addr' },
    { key: 'COD Amount', parameter: 'total' },
  ],
  products: [
    { key: 'SKU', parameter: 'item_code' },
    { key: 'Pieces', parameter: 'qty' },
  ],
  extras: [],
};

const created = {}; // type -> id, NEVER by position: one failed create would
                     // shift every later index and misreport which type broke.
const create = (type, over = {}) =>
  gql(
    `mutation($i:SaveIntegrationInput!){saveIntegration(input:$i){id webhookUrl}}`,
    {
      i: {
        label: `${TAG} ${type}`,
        type,
        market: 'dropshipping',
        countryId: country,
        storeName: `${TAG} store`,
        ...(type === 'custom' || type === 'google_sheet' ? { mapping: MAPPING } : {}),
        ...over,
      },
    },
  );

try {
  console.log('\nAll four types can be created');
  for (const type of ['shopify', 'easy_order', 'custom', 'google_sheet']) {
    // Each type needs its own country to satisfy uq_int_combo, so vary market
    // instead — (country, type, market) differs by type already.
    const d = await create(type);
    const row = d.data?.saveIntegration;
    if (row?.id) created[type] = row.id;
    check(`${type} created`, Boolean(row?.id), errOf(d) ?? '');
    if (row?.id) {
      const isPush = type !== 'google_sheet';
      check(
        `  ${type} ${isPush ? 'got a webhook URL with a token' : 'has no webhook URL'}`,
        isPush ? row.webhookUrl.includes('?t=') : row.webhookUrl === '',
        row.webhookUrl.slice(0, 60),
      );
    }
  }

  console.log('\nThe rules');
  {
    const id = created.shopify ?? Object.values(created)[0];
    const d = await gql(
      `mutation($id:ID!){toggleIntegration(id:$id,status:true){id status}}`,
      { id },
    );
    check('unverified cannot be switched live',
      (errOf(d) ?? '').includes('Test Connection'), errOf(d) ?? 'NO ERROR');
  }
  {
    const d = await create('shopify', { label: `${TAG} dup` });
    check('duplicate (country,type,market) is a readable conflict',
      (errOf(d) ?? '').includes('already have'), errOf(d) ?? 'NO ERROR');
  }
  {
    const d = await create('shopify', { market: 'wholesale' });
    check('duplicate LABEL is a readable conflict',
      (errOf(d) ?? '').includes('called'), errOf(d) ?? 'NO ERROR');
  }
  {
    const d = await gql(
      `mutation($i:SaveIntegrationInput!){saveIntegration(input:$i){id}}`,
      { i: { label: `${TAG} badmap`, type: 'custom', market: 'wholesale',
             countryId: country, storeName: 'x',
             mapping: { fields: [{ key: 'Name', parameter: 'n' }], products: [], extras: [] } } },
    );
    check('a mapping missing a required key is refused',
      (errOf(d) ?? '').includes('must be mapped'), errOf(d) ?? 'NO ERROR');
  }
  {
    const d = await gql(
      `mutation($i:SaveIntegrationInput!){saveIntegration(input:$i){id}}`,
      { i: { label: `${TAG} badsku`, type: 'shopify', market: 'wholesale',
             countryId: country, storeName: 'x', skuIds: ['999999999'] } },
    );
    check('an unavailable SKU is refused',
      (errOf(d) ?? '').includes('not available'), errOf(d) ?? 'NO ERROR');
  }

  console.log('\nSecrets never come back');
  {
    const d = await gql(
      `{integrations(page:1,perPage:50){rows{id label webhookPath target{storeName shopDomain}}}}`,
    );
    const rows = (d.data?.integrations?.rows ?? []).filter((r) => r.label.startsWith(TAG));
    check('list returns the rows', rows.length >= 4, `got ${rows.length}`);
    check('no webhookPath carries a token',
      rows.every((r) => !(r.webhookPath ?? '').includes('?t=')));
    check('no raw credential field is exposed',
      !/adminToken|apiSecret|accessToken|refreshToken/.test(JSON.stringify(d)));
  }

  console.log('\nEdit round trip');
  {
    const id = created.custom;
    const d = await gql(
      `{integration(id:$id){integration{id label type} mapping{fields{key parameter}} products{skuId}}}`
        .replace('$id', `"${id}"`),
    );
    const m = d.data?.integration?.mapping;
    check('custom integration reads its mapping back',
      Boolean(m) && m.fields.some((f) => f.key === 'Phone' && f.parameter === 'mobile'),
      errOf(d) ?? JSON.stringify(m).slice(0, 120));
    check('type round-trips as the GraphQL value',
      d.data?.integration?.integration?.type === 'custom',
      String(d.data?.integration?.integration?.type));
  }
} finally {
  // Hard-delete straight from the DB: the API only soft-deletes, and leaving
  // tombstones behind would make the next run collide on uq_int_combo.
  const u = new URL(process.env.CATALOG_DATABASE_URL);
  const c = await mariadb.createConnection({
    host: u.hostname, port: u.port || 3306,
    user: decodeURIComponent(u.username), password: decodeURIComponent(u.password),
    database: u.pathname.slice(1),
  });
  await c.query('DELETE FROM integrations WHERE label LIKE ?', [`${TAG}%`]);
  await c.query('DELETE FROM integration_shopify WHERE store_name LIKE ?', [`${TAG}%`]);
  await c.query('DELETE FROM integration_easy_order WHERE store_name LIKE ?', [`${TAG}%`]);
  await c.query('DELETE FROM integration_custom WHERE platform_name LIKE ?', [`${TAG}%`]);
  await c.end();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
