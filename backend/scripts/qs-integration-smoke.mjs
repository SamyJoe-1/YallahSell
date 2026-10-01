/**
 * Live smoke for Website Integration → QS Integration (066).
 *
 * Talks to a RUNNING backend and, through it, to the QS DEMO account. It walks
 * the scenarios the happy path never reaches — that is the point of the module —
 * and asserts the parts of QS's behaviour our design depends on:
 *
 *   • QS accepts an order for 99,999 pieces / a zero-stock SKU (so OUR stock
 *     pre-check is the only gate);
 *   • a repeated reference answers code 22 + the original AWB (idempotent retry);
 *   • an unknown SKU is a business error (code 10), bad credentials code 14.
 *
 *   SMOKE_API=http://127.0.0.1:4477/graphql \
 *   QS_ACCOUNT=demo123_567 QS_TOKEN=... node scripts/qs-integration-smoke.mjs
 *
 * Leaves the module DISABLED. Creates real (demo-account) parcels each run.
 */
const API = process.env.SMOKE_API ?? 'http://localhost:4000/graphql';
const EMAIL = process.env.SMOKE_EMAIL ?? 'admin@clickshare.store';
const PASSWORD = process.env.SMOKE_PASSWORD ?? 'Admin@12345';
const ACCOUNT = process.env.QS_ACCOUNT;
const TOKEN = process.env.QS_TOKEN;
if (!ACCOUNT || !TOKEN) {
  console.error('Set QS_ACCOUNT and QS_TOKEN (the demo credentials).');
  process.exit(2);
}

let token = null;
let failures = 0;

async function gql(query, variables = {}, { allowErrors = false } = {}) {
  const res = await fetch(API, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors && !allowErrors) {
    throw new Error(json.errors.map((e) => e.message).join(' | '));
  }
  return json;
}
const data = async (q, v) => (await gql(q, v)).data;

function check(label, cond, detail = '') {
  if (cond) console.log(`  ok    ${label}`);
  else {
    failures += 1;
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

const SETTINGS = `qsSettings { enabled integrated baseUrl accountNumber hasAccessToken cronIntervalMin lastTestOk lastTestMessage }`;
const order = (o) => ({
  name: 'Smoke Test',
  mobile: '0590232123',
  city: 'Riyadh',
  area: 'Al Olaiya',
  address: 'Smoke street 1',
  codAmount: 100,
  items: [{ sku: 'test002', pieces: 1, price: 100 }],
  ...o,
});
const SANDBOX = `mutation($i: QsSandboxOrderInput!){ qsSandboxOrder(input:$i){ ok awb reference message stockRefused } }`;

console.log('\nsign in');
{
  const d = await data(
    `mutation($i: LoginInput!){ login(input:$i){ payload { tokens { accessToken } } } }`,
    { i: { identifier: EMAIL, password: PASSWORD } },
  );
  token = d.login.payload.tokens.accessToken;
  check('developer signs in', !!token);
}

console.log('\npermission wall');
{
  const seller = await gql(
    `mutation($i: LoginInput!){ login(input:$i){ payload { tokens { accessToken } } } }`,
    { i: { identifier: 'seller@clickshare.store', password: 'Seller@12345' } },
    { allowErrors: true },
  );
  const st = seller.data?.login?.payload?.tokens?.accessToken;
  if (st) {
    const keep = token;
    token = st;
    const r = await gql(`{ ${SETTINGS} }`, {}, { allowErrors: true });
    check('a merchant is refused', !!r.errors && !r.data?.qsSettings, JSON.stringify(r.errors?.[0]?.message));
    token = keep;
  } else console.log('  skip  no demo seller login');
}

console.log('\nsettings + connection');
{
  let s = (await data(`{ ${SETTINGS} }`)).qsSettings;
  check('ships DISABLED', s.enabled === false);
  check('reports not integrated', s.integrated === false);

  // Wrong credentials first: the test must FAIL and say why.
  await data(
    `mutation($i: QsSettingsInput!){ qsSaveSettings(input:$i){ enabled } }`,
    { i: { accountNumber: 'bad', accessToken: 'bad' } },
  );
  let t = (await data(`mutation{ qsTestConnection{ ok message } }`)).qsTestConnection;
  check('bad credentials fail the test', t.ok === false, t.message);

  await data(
    `mutation($i: QsSettingsInput!){ qsSaveSettings(input:$i){ enabled } }`,
    { i: { accountNumber: ACCOUNT, accessToken: TOKEN, baseUrl: 'https://erp.quick-silver.express' } },
  );
  t = (await data(`mutation{ qsTestConnection{ ok message } }`)).qsTestConnection;
  check('real credentials pass the test', t.ok === true, t.message);
  s = (await data(`{ ${SETTINGS} }`)).qsSettings;
  check('token stored but never returned', s.hasAccessToken === true && !JSON.stringify(s).includes(TOKEN));

  const en = await gql(`mutation{ qsSetEnabled(enabled:true){ enabled } }`, {}, { allowErrors: true });
  check('cannot be enabled while unwired', !!en.errors && en.data === null, en.errors?.[0]?.message);
  const http = await gql(
    `mutation($i: QsSettingsInput!){ qsSaveSettings(input:$i){ enabled } }`,
    { i: { baseUrl: 'http://evil.example' } },
    { allowErrors: true },
  );
  check('plain-http base URL refused', !!http.errors, http.errors?.[0]?.message);
}

console.log('\nproduct quantity');
{
  const q = (await data(`{ qsProductQuantities(skus:["test002","nope_zzz"]){ sku found available message } }`))
    .qsProductQuantities;
  check('known SKU has stock', q[0].found && q[0].available >= 0, JSON.stringify(q[0]));
  check('unknown SKU reported, not thrown', q[1].found === false, JSON.stringify(q[1]));
}

console.log('\nsandbox orders — the scenarios');
{
  const ref = `smoke-${Date.now()}`;
  const ok = (await data(SANDBOX, { i: order({ reference: ref }) })).qsSandboxOrder;
  check('happy COD order creates + returns AWB', ok.ok && /^QS\d+/.test(ok.awb), JSON.stringify(ok));

  const dup = (await data(SANDBOX, { i: order({ reference: ref }) })).qsSandboxOrder;
  check('same reference → code 22 with the ORIGINAL AWB (idempotent)', !dup.ok && dup.awb === ok.awb, JSON.stringify(dup));

  const oos = (await data(SANDBOX, { i: order({ items: [{ sku: 'test002', pieces: 99999, price: 1 }] }) })).qsSandboxOrder;
  check('out of stock is refused by OUR gate', !oos.ok && oos.stockRefused, oos.message);

  const zero = (await data(SANDBOX, { i: order({ items: [{ sku: 'pda_test002', pieces: 1, price: 1 }] }) })).qsSandboxOrder;
  check('zero-stock SKU refused by OUR gate', !zero.ok && zero.stockRefused, zero.message);

  const raw = (await data(SANDBOX, { i: order({ skipStockCheck: true, items: [{ sku: 'test002', pieces: 99999, price: 1 }] }) })).qsSandboxOrder;
  check('QS itself does NOT reject 99,999 pieces (why the gate is ours)', raw.ok, JSON.stringify(raw));

  const unk = (await data(SANDBOX, { i: order({ skipStockCheck: true, items: [{ sku: 'nope_zzz', pieces: 1, price: 1 }] }) })).qsSandboxOrder;
  check('unknown SKU → QS business error 10', !unk.ok && /code 10/.test(unk.message), unk.message);

  const mixed = (await data(SANDBOX, { i: order({ items: [{ sku: 'test002', pieces: 1, price: 1 }, { sku: 'nope_zzz', pieces: 1, price: 1 }] }) })).qsSandboxOrder;
  check('one bad SKU in a basket refuses the whole order', !mixed.ok && mixed.stockRefused, mixed.message);

  const tr = (await data(`query($a:[String!]!){ qsTrack(awbs:$a){ awb code substatus orderStatus hold recognised } }`, { a: [ok.awb, 'QS001700185', 'QS001700184'] })).qsTrack;
  check('tracking: new_order maps to our status dip', tr.find((t) => t.awb === ok.awb)?.orderStatus === 'dip');
  check('tracking: "Delivery On Progress" maps to dip, NOT delivered', tr.find((t) => t.awb === 'QS001700185')?.orderStatus === 'dip');
  check('tracking: cancel stays dip with a hold', tr.find((t) => t.awb === 'QS001700184')?.orderStatus === 'dip' && tr.find((t) => t.awb === 'QS001700184')?.hold === true);

  const nm = (await data(`mutation{ qsRenameProduct(sku:"test002", name:"Product Test 002"){ sku name } }`)).qsRenameProduct;
  check('product rename round-trips', nm.sku === 'test002');
}

console.log('\nreal-order guards (module disabled)');
{
  const moved = await gql(`mutation{ qsPushOrders(orderIds:["1"], moveOrders:true){ orderId outcome } }`, {}, { allowErrors: true });
  check('a push that would MOVE orders is refused while disabled', !!moved.errors, moved.errors?.[0]?.message);
  const r = (await data(`mutation{ qsPushOrders(orderIds:["999999999"], moveOrders:false){ orderId outcome message } }`)).qsPushOrders;
  check('a missing order is skipped, not a crash', r[0].outcome === 'skipped', JSON.stringify(r[0]));
  const cyc = (await data(`mutation{ qsRunCycle{ ran summary } }`)).qsRunCycle;
  check('cron cycle is inert while disabled', cyc.ran === false, cyc.summary);
}

console.log('\ncall log');
{
  const l = (await data(`{ qsCallLog(page:1, perPage:5){ items { endpoint ok request } pageInfo { total } } }`)).qsCallLog;
  check('every call was recorded', l.pageInfo.total > 5);
  check('credentials never appear in the log', !JSON.stringify(l).includes(TOKEN));
}

console.log(failures ? `\n${failures} check(s) FAILED` : '\nall checks passed');
process.exit(failures ? 1 : 0);
