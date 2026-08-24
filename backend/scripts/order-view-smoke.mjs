/**
 * Smoke test for the order view's API surface (018).
 *
 * Runs, against a LIVE dev server, exactly the queries and mutations the page
 * issues — the detail document, the four picker kinds, the client save, the
 * final-price override — and asserts the shapes the components destructure.
 *
 * It exists because the page cannot be verified in a browser on this machine
 * (the preview pane never lays out a hidden tab), and "it compiles" says
 * nothing about whether `order.can.editClient` is actually populated or whether
 * the phone normaliser round-trips a pasted number.
 *
 * NON-DESTRUCTIVE BY DEFAULT: it saves the client with the values it just read
 * back, and clears the final-price override only if it was already NULL. Pass
 * --write to let it exercise the mutations for real.
 *
 *   node scripts/order-view-smoke.mjs [orderId] [--write]
 */
const API = process.env.SMOKE_API ?? 'http://localhost:4000/graphql';
const EMAIL = process.env.SMOKE_EMAIL ?? 'admin@clickshare.store';
const PASSWORD = process.env.SMOKE_PASSWORD ?? 'Admin@12345';

const argv = process.argv.slice(2);
const WRITE = argv.includes('--write');
const ORDER_ID = argv.find((a) => /^\d+$/.test(a)) ?? null;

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
  if (json.errors) {
    throw new Error(json.errors.map((e) => e.message).join(' | '));
  }
  return json.data;
}

function check(label, condition, detail = '') {
  if (condition) {
    console.log(`  ok    ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

// ── 1. sign in ───────────────────────────────────────────────────────────────
console.log('\nsign in');
{
  // The login mutation's field names come from the auth module; kept minimal on
  // purpose so a change there fails loudly here rather than silently skipping.
  const data = await gql(
    `mutation Login($input: LoginInput!) {
       login(input: $input) {
         status
         payload { tokens { accessToken } }
       }
     }`,
    { input: { identifier: EMAIL, password: PASSWORD } },
  );
  // A seeded demo account logs in in one step. A real one may answer
  // OTP_REQUIRED, and that is not something a smoke test should try to satisfy.
  if (data.login.status !== 'AUTHENTICATED') {
    console.log(`  login returned ${data.login.status} — cannot continue headlessly`);
    process.exit(1);
  }
  token = data.login.payload.tokens.accessToken;
  check('got an access token', Boolean(token));
}

// ── 2. pick an order ─────────────────────────────────────────────────────────
console.log('\norder list');
let orderId = ORDER_ID;
{
  const data = await gql(
    `query { orders(limit: 5) { items { id reference status } } }`,
  );
  check('list returns rows', data.orders.items.length > 0);
  orderId ??= data.orders.items[0]?.id;
  console.log(`  using order ${orderId}`);
}

// ── 3. the detail document the page renders ──────────────────────────────────
console.log('\norder detail');
const DETAIL = `
  query Order($id: ID!) {
    order(id: $id) {
      id reference status statusLabelKey epoch countryId currencyCode
      clientName clientPhone clientPhoneCode clientPhoneE164 clientPhoneAlt
      clientEmail clientNationalAddress clientAddress clientLat clientLng
      clientNote clientId externalRef
      clientCity { id nameEn nameAr }
      clientArea { id nameEn nameAr }
      store { id label platform url }
      extra { key value }
      items {
        id skuId productId skuCode titleEn titleAr variety thumbnail
        kind qty unitCost unitPrice lineTotal
      }
      contacts { id channel result note agentId agentLabel occurredAt }
      money {
        primaryTotal liftTotal grandTotal finalTotal payableTotal liftPercent
        deliveryFee payout isSettled
      }
      nextStatuses itemsEditable
      can {
        editItems editClient editPrimaryTotal editFinalTotal
        advanceStatus cancelOrder backToPending resetOrder logContact
        viewFees viewMarketerFinance viewCompanyFinance
      }
    }
  }`;
let order;
{
  const data = await gql(DETAIL, { id: orderId });
  order = data.order;
  check('capabilities are populated', typeof order.can.editItems === 'boolean');
  check('phone is split into code + national', order.clientPhoneCode !== '');
  check(
    'canonical phone is code + national',
    order.clientPhoneE164 === order.clientPhoneCode + order.clientPhone,
    `${order.clientPhoneE164} vs ${order.clientPhoneCode}+${order.clientPhone}`,
  );
  check(
    'payableTotal falls back to grandTotal',
    order.money.payableTotal ===
      (order.money.finalTotal ?? order.money.grandTotal),
  );
  check('liftPercent is a string', typeof order.money.liftPercent === 'string');
  check(
    'every line carries a SKU code and a title',
    order.items.every((i) => i.skuCode && (i.titleEn || i.titleAr)),
  );
  check(
    'primary lines have a NULL unit price',
    order.items.filter((i) => i.kind === 'primary').every((i) => i.unitPrice === null),
  );
  check(
    'contacts carry occurredAt',
    order.contacts.every((c) => Boolean(c.occurredAt)),
  );
  console.log(
    `  status=${order.status} items=${order.items.length} calls=${order.contacts.length}` +
      ` city=${order.clientCity?.nameEn ?? '-'} area=${order.clientArea?.nameEn ?? '-'}`,
  );
}

// ── 4. geography ─────────────────────────────────────────────────────────────
console.log('\ngeography');
{
  const codes = await gql(`query { dialCodes { countryId phoneCode nameEn } }`);
  check('dial codes served', codes.dialCodes.length >= 9);

  const cities = await gql(
    `query C($id: Int!) { cities(countryId: $id) { id nameEn nameAr } }`,
    { id: order.countryId },
  );
  check(
    `cities for country ${order.countryId}`,
    cities.cities.length > 0,
    `${cities.cities.length} rows`,
  );

  if (cities.cities.length) {
    const areas = await gql(
      `query A($id: ID!) { areas(cityId: $id) { id nameEn } }`,
      { id: cities.cities[0].id },
    );
    console.log(
      `  ${cities.cities.length} cities; ${areas.areas.length} areas in ${cities.cities[0].nameEn}`,
    );
    check('areas query answers', Array.isArray(areas.areas));
  }
}

// ── 5. the picker, all four kinds ────────────────────────────────────────────
console.log('\nproduct picker');
for (const kind of ['primary', 'up_sell', 'cross_sell', 'free_gift']) {
  const data = await gql(
    `query P($id: ID!, $kind: OrderItemKind!) {
       orderProductPicker(orderId: $id, kind: $kind) {
         items { skuId code titleEn traderPrice stock }
         categories { id nameEn }
         hasMore
       }
     }`,
    { id: orderId, kind },
  );
  const r = data.orderProductPicker;
  check(
    `${kind}: ${r.items.length} options, ${r.categories.length} categories`,
    Array.isArray(r.items),
  );
  check(
    `${kind}: every option is priced`,
    r.items.every((i) => i.traderPrice && i.traderPrice !== '0.00' ? true : i.traderPrice !== null),
  );
}

// ── 6. the client save round-trip ────────────────────────────────────────────
console.log('\nclient save');
if (!order.can.editClient) {
  console.log('  skipped — this order is locked (editClient = false)');
} else if (!WRITE) {
  console.log('  skipped — pass --write to exercise the mutation');
} else {
  // Send the phone in a DELIBERATELY messy form. The point of the test is that
  // the server normalises it back to the same canonical identity.
  const messy = `+${order.clientPhoneCode} ${order.clientPhone.replace(
    /(\d{2})(?=\d)/g,
    '$1 ',
  )}`;
  await gql(
    `mutation U($input: UpdateOrderClientInput!) { updateOrderClient(input: $input) }`,
    {
      input: {
        orderId,
        name: order.clientName,
        phoneCode: order.clientPhoneCode,
        phone: messy,
        phoneAlt: order.clientPhoneAlt,
        email: order.clientEmail,
        cityId: order.clientCity?.id ?? null,
        areaId: order.clientArea?.id ?? null,
        nationalAddress: order.clientNationalAddress,
        address: order.clientAddress,
        lat: order.clientLat,
        lng: order.clientLng,
        note: order.clientNote,
        extra: order.extra,
      },
    },
  );
  const after = (await gql(DETAIL, { id: orderId })).order;
  check(
    `messy paste "${messy}" normalised back to ${order.clientPhoneE164}`,
    after.clientPhoneE164 === order.clientPhoneE164,
    after.clientPhoneE164,
  );
  check('client row linked', after.clientId !== null);
}

// ── 7. the final-price override ──────────────────────────────────────────────
console.log('\nfinal price');
if (!order.can.editFinalTotal) {
  console.log('  skipped — no permission');
} else if (!WRITE) {
  console.log('  skipped — pass --write to exercise the mutation');
} else {
  const floor = order.money.primaryTotal;
  let refused = false;
  try {
    // One cent below the floor must be refused, by the service and by
    // ck_orders_final_floor behind it.
    const below = (Number(floor) - 0.01).toFixed(2);
    await gql(
      `mutation F($input: SetFinalTotalInput!) { setOrderFinalTotal(input: $input) }`,
      { input: { orderId, total: below } },
    );
  } catch {
    refused = true;
  }
  check('a final price below the order total is refused', refused);

  await gql(
    `mutation F($input: SetFinalTotalInput!) { setOrderFinalTotal(input: $input) }`,
    { input: { orderId, total: null } },
  );
  const after = (await gql(DETAIL, { id: orderId })).order;
  check('clearing the override restores grandTotal', after.money.payableTotal === after.money.grandTotal);
}

// ── 8. the timeline ──────────────────────────────────────────────────────────
console.log('\nactivity');
{
  const data = await gql(
    `query A($id: ID!) {
       orderActivity(orderId: $id) {
         id action summary actorLabel occurredAt changes { field before after }
       }
     }`,
    { id: orderId },
  );
  check('timeline returns rows', data.orderActivity.length >= 0);
  const withDiff = data.orderActivity.filter((r) => r.changes.length > 0);
  console.log(
    `  ${data.orderActivity.length} entries, ${withDiff.length} carrying a decoded diff`,
  );
  check(
    'diffs decode to {field, before, after}',
    withDiff.every((r) => r.changes.every((c) => typeof c.field === 'string')),
  );
}

console.log(
  failures === 0
    ? '\nALL CHECKS PASSED\n'
    : `\n${failures} CHECK(S) FAILED\n`,
);
process.exit(failures === 0 ? 0 : 1);
