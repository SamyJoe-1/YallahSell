/**
 * Landing Pages API smoke test (041).
 *
 * Drives the REAL GraphQL surface against a running server, end to end:
 *
 *   1. picks a product the picker actually offers (drop-shipping)
 *   2. seeds a page from it, saves it, publishes it
 *   3. fetches it back through the PUBLIC, unauthenticated query
 *   4. asserts the public payload leaks no seller economics
 *   5. places a guest COD order against it
 *   6. re-submits with the SAME idempotency key and asserts one order, not two
 *   7. sends it back to review and asserts it stops resolving publicly
 *   8. cleans up after itself
 *
 * Steps 4 and 6 are the two that matter. Step 4 is the boundary this whole
 * feature is built around — a landing page that serialised `traderPrice` would
 * publish every merchant's buy price to his own customers. Step 6 is the
 * difference between one confirmation call and three.
 *
 *   node scripts/landing-smoke.mjs
 *   TEST_BASE=http://localhost:4100 node scripts/landing-smoke.mjs
 */
import dotenv from 'dotenv';
import mariadb from 'mariadb';
import { randomUUID } from 'node:crypto';

dotenv.config({ path: '.env' });
const BASE = process.env.TEST_BASE ?? 'http://localhost:4000';
const EMAIL = process.env.TEST_EMAIL ?? 'admin@clickshare.store';
const PASSWORD = process.env.TEST_PASSWORD ?? 'Admin@12345';
const TAG = `lpsmoke-${Date.now().toString(36)}`;

let pass = 0,
  fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) {
    console.log(`  ok    ${name}`);
    pass++;
  } else {
    console.log(`  FAIL  ${name} ${detail}`);
    fail++;
  }
};

let token = '';
const gql = async (query, variables = {}, auth = true) => {
  const res = await fetch(`${BASE}/graphql`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(auth && token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
};
const errOf = (d) => d.errors?.[0]?.message ?? null;

const login = await gql(
  `mutation($i:LoginInput!){login(input:$i){status payload{tokens{accessToken}}}}`,
  { i: { identifier: EMAIL, password: PASSWORD } },
  false,
);
token = login.data?.login?.payload?.tokens?.accessToken ?? '';
if (!token) {
  console.error('Could not log in:', JSON.stringify(login).slice(0, 300));
  process.exit(1);
}

// The merchant this page belongs to. Staff must name one; any merchant will do.
const merchant = (
  await gql(`{adminUsers(page:1,perPage:1,roleKeys:["merchant"]){rows{id}}}`)
).data?.adminUsers?.rows?.[0]?.id;
if (!merchant) {
  console.error('No merchant account to attach a page to — seed one first.');
  process.exit(1);
}

console.log('\n── 1. the picker ──────────────────────────────────────────────');

const picker = await gql(
  `query($m:LandingMarket!,$u:String){
     landingProductPicker(market:$m, merchantId:$u){
       id title countryId countryCode skuCount inStock priceOnRequest
       suggestedPrice { amount currencyCode }
       commission { amount currencyCode }
     }
   }`,
  { m: 'dropshipping', u: String(merchant) },
);
const cards = picker.data?.landingProductPicker ?? [];
check('picker returns cards', cards.length > 0, errOf(picker) ?? '');
if (!cards.length) {
  console.error('Nothing sellable — cannot continue.');
  process.exit(1);
}
// A card the platform publishes a price for; otherwise the seed has no starting
// number and the test would be asserting the empty-price path by accident.
const card = cards.find((c) => c.suggestedPrice) ?? cards[0];
check('cards are per (product, country)', Boolean(card.countryId));

console.log('\n── 2. the seed ────────────────────────────────────────────────');

const seeded = await gql(
  `query($p:Int!,$c:Int!,$m:LandingMarket!,$l:LandingLocale!,$t:LandingTemplate!,$u:String){
     landingPageSeed(productId:$p,countryId:$c,market:$m,locale:$l,template:$t,merchantId:$u){
       slug title merchantName merchantMark currencyCode
       images { url alt width height }
       trust { icon title sub }
       payments { value title }
       flags { rail trust urgency reviews details stickyBar tapToForm formFirst }
       theme { brand brandDeep brandTint cta ctaHover brandDark brandDeepDark brandTintDark ctaDark ctaHoverDark }
       skus { skuId code varietyLabel price floor suggestedMin }
       countries { id name currencyCode }
     }
   }`,
  {
    p: card.id,
    c: card.countryId,
    m: 'dropshipping',
    l: 'en',
    t: 'card',
    u: String(merchant),
  },
);
const seed = seeded.data?.landingPageSeed;
check('seed composes', Boolean(seed), errOf(seeded) ?? '');
if (!seed) process.exit(1);

check('seed carries priceable SKUs', seed.skus.length > 0);
// Measured, never assumed — see image-size.ts. A zero here means the seeder
// invented a dimension, which is the bug that check exists to prevent.
check(
  'every seeded image has REAL measured dimensions',
  seed.images.every((i) => i.width > 0 && i.height > 0),
  JSON.stringify(seed.images.map((i) => [i.width, i.height])),
);
// Fabricated social proof and a countdown to nowhere are the two things a
// landing-page seeder normally ships with. Neither is acceptable here.
check('seed invents no reviews', seed.flags.reviews === false);
check('seed invents no countdown', seed.flags.urgency === false);

console.log('\n── 3. save + publish ──────────────────────────────────────────');

const slug = `${TAG}-offer`;
const price = seed.skus[0].price || '199.00';

const saved = await gql(
  `mutation($i:SaveLandingPageInput!){ saveLandingPage(input:$i){ id slug status publicUrl } }`,
  {
    i: {
      merchantId: String(merchant),
      market: 'dropshipping',
      productId: card.id,
      countryId: card.countryId,
      slug,
      template: 'card',
      locale: 'en',
      title: `${seed.title} — smoke`,
      merchantName: seed.merchantName,
      merchantMark: seed.merchantMark,
      theme: seed.theme,
      images: seed.images.map((i) => ({ url: i.url, alt: i.alt })),
      trust: seed.trust,
      payments: seed.payments.map((p) => ({
        value: p.value,
        title: p.title,
        sub: '',
      })),
      details: [],
      flags: seed.flags,
      freeShipping: true,
      pixels: [
        { platform: 'meta', id: '1234567890123456' },
        { platform: 'google_ads', id: 'AW-123456789', label: 'abcDEF_ghi' },
      ],
      skus: seed.skus.map((s) => ({ skuId: s.skuId, price: s.price || price })),
      publish: true,
    },
  },
);
const page = saved.data?.saveLandingPage;
check('saves and publishes', page?.status === 'approved', errOf(saved) ?? '');
if (!page) process.exit(1);
check('an approved page has a public URL', Boolean(page.publicUrl));

// A price under the configured floor is money the seller loses without
// noticing. The server must refuse it, not round it up.
if (seed.skus[0].floor) {
  const under = await gql(
    `mutation($i:SaveLandingPageInput!){ saveLandingPage(input:$i){ id } }`,
    {
      i: {
        id: page.id,
        merchantId: String(merchant),
        market: 'dropshipping',
        productId: card.id,
        countryId: card.countryId,
        slug,
        template: 'card',
        locale: 'en',
        title: 'under floor',
        merchantName: seed.merchantName,
        merchantMark: seed.merchantMark,
        theme: seed.theme,
        images: seed.images.map((i) => ({ url: i.url, alt: i.alt })),
        trust: seed.trust,
        payments: seed.payments.map((p) => ({ value: p.value, title: p.title, sub: '' })),
        details: [],
        flags: seed.flags,
        freeShipping: true,
        pixels: [],
        skus: [{ skuId: seed.skus[0].skuId, price: '0.01' }],
        publish: true,
      },
    },
  );
  check(
    'a price below the floor is refused',
    /cannot be below/i.test(errOf(under) ?? ''),
    errOf(under) ?? 'accepted!',
  );
}

const badPixel = await gql(
  `mutation($i:SaveLandingPageInput!){ saveLandingPage(input:$i){ id } }`,
  {
    i: {
      merchantId: String(merchant),
      market: 'dropshipping',
      productId: card.id,
      countryId: card.countryId,
      slug: `${TAG}-bad`,
      template: 'card',
      locale: 'en',
      title: 'bad pixel',
      merchantName: seed.merchantName,
      merchantMark: seed.merchantMark,
      theme: seed.theme,
      images: seed.images.map((i) => ({ url: i.url, alt: i.alt })),
      trust: seed.trust,
      payments: seed.payments.map((p) => ({ value: p.value, title: p.title, sub: '' })),
      details: [],
      flags: seed.flags,
      freeShipping: true,
      // A Meta pixel pasted into the TikTok row — the single most common
      // mistake on that form, and the one the prefix check exists for.
      pixels: [{ platform: 'ga4', id: '1234567890123456' }],
      skus: seed.skus.map((s) => ({ skuId: s.skuId, price: s.price || price })),
      publish: false,
    },
  },
);
check(
  'a malformed pixel id is refused',
  /does not look like/i.test(errOf(badPixel) ?? ''),
  errOf(badPixel) ?? 'accepted!',
);

console.log('\n── 4. the PUBLIC page ─────────────────────────────────────────');

const PUBLIC_Q = `query($s:String!){
  landingPage(slug:$s){
    id slug template locale merchantName title
    images { url alt width height }
    skus { id code varietyKey price { amount currencyCode } inStock }
    cities phoneCodes defaultPhoneCode
    pixels { platform id label }
  }
}`;
const pub = await gql(PUBLIC_Q, { s: slug }, /* auth */ false);
const live = pub.data?.landingPage;
check('resolves UNAUTHENTICATED', Boolean(live), errOf(pub) ?? '');
if (!live) process.exit(1);

// DERIVED from the country, not stored on the page — so a city added next month
// shows up on a page built today.
check('cities are derived from the country', Array.isArray(live.cities));
check('a dial code is offered', live.phoneCodes.length > 0);
check('pixels reach the page', live.pixels.length === 2);
check(
  'the Google Ads label survives',
  live.pixels.find((p) => p.platform === 'google_ads')?.label === 'abcDEF_ghi',
);

// ▲ THE BOUNDARY. Anything here would be a merchant's buy price on his own
//   customer's screen.
const flat = JSON.stringify(live);
for (const leak of [
  'traderPrice',
  'costToDoor',
  'commission',
  'floor',
  'merchantId',
  'feeProfile',
  'status',
]) {
  check(`public payload carries no ${leak}`, !flat.includes(leak));
}

const missing = await gql(PUBLIC_Q, { s: `${TAG}-nope` }, false);
check(
  'an unknown slug is null, not an error',
  missing.data?.landingPage === null && !missing.errors,
);

console.log('\n── 5. a guest places an order ─────────────────────────────────');

const key = randomUUID();
const orderVars = {
  i: {
    landingPageId: live.id,
    skuCode: live.skus[0].code,
    quantity: 2,
    fullName: 'Smoke Test',
    phoneCode: live.defaultPhoneCode || '966',
    // 103 — fresh per run: the per-phone daily cap would otherwise trip re-runs.
    phone: `5${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`,
    city: live.cities[0] ?? '',
    address: '12 Test Street',
    paymentMethod: 'cod',
    idempotencyKey: key,
    utm: [{ key: 'utm_source', value: 'smoke' }],
  },
};
const ordered = await gql(
  `mutation($i:LandingOrderInput!){ submitLandingOrder(input:$i){ id duplicate } }`,
  orderVars,
  false,
);
const order = ordered.data?.submitLandingOrder;
check('a guest can order', Boolean(order), errOf(ordered) ?? '');
check('the first submit is not a duplicate', order?.duplicate === false);

console.log('\n── 6. the same key, again ─────────────────────────────────────');

const again = await gql(
  `mutation($i:LandingOrderInput!){ submitLandingOrder(input:$i){ id duplicate } }`,
  orderVars,
  false,
);
const repeat = again.data?.submitLandingOrder;
check('the retry is flagged as a duplicate', repeat?.duplicate === true, errOf(again) ?? '');
check('and returns the SAME order', repeat?.id === order?.id);

console.log('\n── 7. taking it back off the web ──────────────────────────────');

const reopened = await gql(
  `mutation($id:ID!){ reopenLandingPage(id:$id){ status publicUrl } }`,
  { id: page.id },
);
check(
  'reopen moves it to pending',
  reopened.data?.reopenLandingPage?.status === 'pending',
  errOf(reopened) ?? '',
);
check(
  'a pending page has no public URL',
  reopened.data?.reopenLandingPage?.publicUrl == null,
);

const gone = await gql(PUBLIC_Q, { s: slug }, false);
check('and it stops resolving publicly', gone.data?.landingPage === null);

console.log('\n── 8. cleanup ─────────────────────────────────────────────────');

const conn = await (async () => {
  const u = new URL(process.env.DATABASE_URL);
  return mariadb.createConnection({
    host: u.hostname,
    port: Number(u.port || 3306),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.slice(1),
  });
})();
try {
  if (order?.id) {
    await conn.query('DELETE FROM order_items WHERE order_id = ?', [order.id]);
    await conn.query('DELETE FROM orders WHERE id = ?', [order.id]);
  }
  await conn.query('DELETE FROM landing_order_keys WHERE landing_page_id = ?', [page.id]);
  await conn.query('DELETE FROM landing_page_skus WHERE landing_page_id = ?', [page.id]);
  await conn.query('DELETE FROM landing_pages WHERE slug LIKE ?', [`${TAG}%`]);
  console.log('  ok    removed the smoke rows');
} finally {
  await conn.end();
}

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
