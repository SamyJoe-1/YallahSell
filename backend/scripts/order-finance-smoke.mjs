/**
 * Smoke test for the reworked order-view Finance section (030).
 *
 * Against a LIVE dev server, signs in, then for a drop-shipping order and a
 * non-drop-shipping order pulls `order(id).money` and asserts the new
 * display figures the Finance card renders directly:
 *
 *   rtoFee · operationFee · productCost · primaryProfit · totalProfit ·
 *   platformShare · merchantNet
 *
 * and the invariants behind them:
 *
 *   • operationFee is "0.00" until the order is delivered/returned
 *   • productCost = primaryCostTotal + liftCostTotal + freeGiftCost
 *   • merchantNet = payableTotal − (feesTotal ?? 0)
 *   • rtoFee is 0.00 unless the order is a returned drop-shipping one
 *
 *   node scripts/order-finance-smoke.mjs [dropOrderId] [otherOrderId]
 */
const API = process.env.SMOKE_API ?? 'http://localhost:4000/graphql';
const EMAIL = process.env.SMOKE_EMAIL ?? 'admin@clickshare.store';
const PASSWORD = process.env.SMOKE_PASSWORD ?? 'Admin@12345';

const argv = process.argv.slice(2).filter((a) => /^\d+$/.test(a));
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

function check(label, cond, detail = '') {
  if (cond) console.log(`  ok    ${label}`);
  else {
    failures += 1;
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

const money = (s) => Number(s);
const near = (a, b) => Math.abs(money(a) - money(b)) < 0.005;

console.log('\nsign in');
{
  const data = await gql(
    `mutation Login($input: LoginInput!) {
       login(input: $input) { status payload { tokens { accessToken } } }
     }`,
    { input: { identifier: EMAIL, password: PASSWORD } },
  );
  if (data.login.status !== 'AUTHENTICATED') {
    console.log(`  login returned ${data.login.status} — cannot continue`);
    process.exit(1);
  }
  token = data.login.payload.tokens.accessToken;
  check('got an access token', Boolean(token));
}

console.log('\nfind one order of each kind');
let dropId = argv[0] ?? null;
let otherId = argv[1] ?? null;
{
  const data = await gql(
    `query { orders(page: 1, perPage: 100) { rows { id type status } } }`,
  );
  const rows = data.orders.rows;
  check('list returns rows', rows.length > 0, `${rows.length}`);
  dropId ??= rows.find((r) => r.type === 'drop_shipping')?.id ?? null;
  otherId ??= rows.find((r) => r.type !== 'drop_shipping')?.id ?? null;
  console.log(`  drop=${dropId ?? '(none)'}  other=${otherId ?? '(none)'}`);
}

const MONEY = `
  money {
    primaryCostTotal liftCostTotal freeGiftCost grandTotal
    deliveryFee rtoFee callcenterFee operationFee feesTotal payableTotal
    marketerPrimaryNet payout companyLiftNet
    productCost primaryProfit totalProfit platformShare merchantNet
  }`;

async function inspect(kind, id) {
  if (!id) {
    console.log(`\n${kind}: no order available — skipped`);
    return;
  }
  console.log(`\n${kind} order ${id}`);
  const { order: o } = await gql(
    `query Order($id: ID!) { order(id: $id) { id type status ${MONEY} } }`,
    { id },
  );
  const m = o.money;
  console.log(
    `  status=${o.status}  operationFee=${m.operationFee} rtoFee=${m.rtoFee} ` +
      `productCost=${m.productCost} primaryProfit=${m.primaryProfit} ` +
      `totalProfit=${m.totalProfit} platformShare=${m.platformShare} ` +
      `merchantNet=${m.merchantNet}`,
  );

  for (const f of [
    'rtoFee',
    'operationFee',
    'productCost',
    'primaryProfit',
    'totalProfit',
    'platformShare',
    'merchantNet',
  ]) {
    check(`money.${f} is a decimal string`, /^-?\d+\.\d{2}$/.test(m[f]), m[f]);
  }

  check(
    'productCost = primaryCost + liftCost + freeGift',
    near(
      m.productCost,
      money(m.primaryCostTotal) + money(m.liftCostTotal) + money(m.freeGiftCost),
    ),
    m.productCost,
  );
  check(
    'primaryProfit mirrors projected marketerPrimaryNet',
    near(m.primaryProfit, m.marketerPrimaryNet),
  );
  check('totalProfit mirrors projected payout', near(m.totalProfit, m.payout));
  check(
    'platformShare mirrors projected companyLiftNet',
    near(m.platformShare, m.companyLiftNet),
  );
  check(
    'merchantNet = payableTotal − feesTotal',
    near(m.merchantNet, money(m.payableTotal) - money(m.feesTotal ?? '0')),
    `${m.merchantNet} vs ${money(m.payableTotal) - money(m.feesTotal ?? '0')}`,
  );

  const terminal = o.status === 'delivered' || o.status === 'returned';
  if (!terminal) {
    check('operationFee is 0.00 before delivered/returned', m.operationFee === '0.00');
  } else if (o.type === 'drop_shipping') {
    // Delivered = delivery leg + call-centre leg; returned = RTO leg only.
    const expect =
      o.status === 'returned'
        ? m.rtoFee
        : (money(m.deliveryFee) + money(m.callcenterFee)).toFixed(2);
    check('operationFee tracks the terminal outcome', m.operationFee === expect, m.operationFee);
  }
  if (!(o.type === 'drop_shipping' && o.status === 'returned')) {
    check('rtoFee is 0.00 outside a returned drop-shipping order', m.rtoFee === '0.00');
  }
}

await inspect('drop_shipping', dropId);
await inspect('non-drop', otherId);

console.log(`\n${failures === 0 ? 'PASS' : `FAIL (${failures})`}`);
process.exit(failures === 0 ? 0 : 1);
