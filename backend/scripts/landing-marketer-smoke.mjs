/**
 * Landing Pages marketer kit + merchant store (083) — end-to-end API test.
 *
 * Drives the REAL GraphQL surface against a running server:
 *
 *   1. builds a page WITH a quantity-offer ladder, WhatsApp and thank-you copy,
 *      and proves every offer rule is enforced server-side
 *   2. reads it back publicly — offers, normalised WhatsApp, no economics leak
 *   3. counts views through the beacon (bot + junk-id filtering included)
 *   4. captures an abandoned checkout, upserts it, and proves the SAME form's
 *      order closes it and is priced from the ladder (not unit × qty)
 *   5. converts a second lead from the dashboard and dismisses a third
 *   6. reads the 30-day funnel off the seller's list
 *   7. proves an order no longer flushes every public page (`ver:lp` steady)
 *   8. duplicates the page (A/B) and edits the live one through the draft gate
 *   9. builds the seller's STORE, reads it publicly, links it from the page,
 *      and switches it off
 *  10. cleans up
 *
 *   node scripts/landing-marketer-smoke.mjs
 */
import dotenv from 'dotenv';
import mariadb from 'mariadb';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

dotenv.config({ path: '.env' });
const BASE = process.env.TEST_BASE ?? 'http://localhost:4000';
const EMAIL = process.env.TEST_EMAIL ?? 'admin@clickshare.store';
const PASSWORD = process.env.TEST_PASSWORD ?? 'Admin@12345';
const TAG = `lpmk-${Date.now().toString(36)}`;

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
const gql = async (query, variables = {}, auth = true, headers = {}) => {
  const res = await fetch(`${BASE}/graphql`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(auth && token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
};
const errOf = (d) => d.errors?.[0]?.message ?? null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BROWSER = {
  'user-agent':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
};
const redisGet = (key) => {
  try {
    return execSync(`wsl -d Ubuntu -u root -- redis-cli GET ${key}`, { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
};

const conn = await (async () => {
  const u = new URL(process.env.DATABASE_URL);
  return mariadb.createConnection({
    host: u.hostname,
    port: Number(u.port || 3306),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.slice(1),
    bigIntAsNumber: true,
  });
})();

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
const merchant = String(
  (await gql(`{adminUsers(page:1,perPage:1,roleKeys:["merchant"]){rows{id}}}`)).data
    ?.adminUsers?.rows?.[0]?.id ?? '',
);
if (!merchant) {
  console.error('No merchant account to attach a page to.');
  process.exit(1);
}

const orderIds = [];
const pageIds = [];

try {
  console.log('\n── 1. build a page with a quantity ladder ─────────────────────');

  const cards =
    (
      await gql(
        `query($u:String){ landingProductPicker(market:dropshipping, merchantId:$u){ id countryId suggestedPrice { amount } } }`,
        { u: merchant },
      )
    ).data?.landingProductPicker ?? [];
  check('picker returns cards', cards.length > 0);
  const card = cards.find((c) => c.suggestedPrice) ?? cards[0];

  const seed = (
    await gql(
      `query($p:Int!,$c:Int!,$u:String){
        landingPageSeed(productId:$p,countryId:$c,market:dropshipping,locale:en,template:card,merchantId:$u){
          title merchantName merchantMark
          images { url alt }
          trust { icon title sub }
          payments { value title sub }
          flags { rail trust urgency reviews details stickyBar tapToForm formFirst }
          theme { brand brandDeep brandTint cta ctaHover brandDark brandDeepDark brandTintDark ctaDark ctaHoverDark }
          skus { skuId price floor }
        }
      }`,
      { p: card.id, c: card.countryId, u: merchant },
    )
  ).data?.landingPageSeed;
  check('seed composes', Boolean(seed));
  if (!seed) throw new Error('no seed');

  // One price for every variety (offers require it), comfortably above floor.
  const floor = Math.max(0, ...seed.skus.map((s) => Number(s.floor || 0)));
  const base = Math.max(floor * 1.5, ...seed.skus.map((s) => Number(s.price || 0)), 100);
  const P = Math.ceil(base);
  const T2 = Math.round(P * 1.8);
  const T3 = Math.round(P * 2.5);
  const slug = `${TAG}-offer`;

  const pageInput = (over = {}) => ({
    merchantId: merchant,
    market: 'dropshipping',
    productId: card.id,
    countryId: card.countryId,
    slug,
    template: 'card',
    locale: 'en',
    title: `${seed.title} — marketer kit`,
    merchantName: seed.merchantName,
    merchantMark: seed.merchantMark,
    theme: seed.theme,
    images: seed.images.map((i) => ({ url: i.url, alt: i.alt })),
    trust: seed.trust,
    payments: seed.payments,
    details: [{ icon: 'help', title: 'How long is delivery?', html: '<p>2–4 days.</p>' }],
    reviews: { score: '4.8', count: '120', items: [{ name: 'Sara', text: 'Great' }] },
    flags: { ...seed.flags, reviews: true },
    copy: { submit: 'Buy now — pay at the door' },
    freeShipping: true,
    pixels: [{ platform: 'meta', id: '1234567890123456' }],
    skus: seed.skus.map((s) => ({ skuId: s.skuId, price: `${P}.00` })),
    offers: [
      { qty: 3, total: `${T3}.00` },
      { qty: 2, total: `${T2}.00`, label: 'Most popular' },
    ],
    whatsapp: '+966 50-123-4567',
    thankYouMessage: 'Thanks! We will call you within the hour.',
    publish: true,
    ...over,
  });
  const SAVE = `mutation($i:SaveLandingPageInput!){ saveLandingPage(input:$i){ id slug status hasDraftPending } }`;

  // ── offer rules, each refused server-side ──
  const refuse = async (name, over, re) => {
    const r = await gql(SAVE, { i: pageInput({ slug: `${TAG}-bad`, ...over }) });
    check(name, re.test(errOf(r) ?? ''), errOf(r) ?? 'accepted!');
    if (r.data?.saveLandingPage?.id) pageIds.push(r.data.saveLandingPage.id);
  };
  await refuse(
    'an offer that is not cheaper than singles is refused',
    { offers: [{ qty: 2, total: `${P * 2}.00` }] },
    /has to cost less/i,
  );
  await refuse(
    'a bigger bundle cheaper than a smaller one is refused',
    { offers: [{ qty: 2, total: `${T2}.00` }, { qty: 3, total: `${T2 - 1}.00` }] },
    /more than the smaller bundle/i,
  );
  await refuse(
    'two offers for the same quantity are refused',
    { offers: [{ qty: 2, total: `${T2}.00` }, { qty: 2, total: `${T2 + 1}.00` }] },
    /two offers/i,
  );
  if (floor > 0) {
    await refuse(
      'an offer under the per-piece floor is refused',
      // Unit just above floor, so "2 for (2×floor − 1)" is a real discount and
      // dearer than one piece — only the floor rule can refuse it.
      {
        skus: seed.skus.map((s) => ({ skuId: s.skuId, price: `${Math.ceil(floor * 1.2)}.00` })),
        offers: [{ qty: 2, total: `${Math.floor(floor * 2) - 1}.00` }],
      },
      /cannot be below/i,
    );
  }
  if (seed.skus.length > 1) {
    await refuse(
      'offers with varieties at different prices are refused',
      {
        skus: seed.skus.map((s, i) => ({ skuId: s.skuId, price: `${P + i}.00` })),
      },
      /same price/i,
    );
  }
  await refuse('a junk WhatsApp number is refused', { whatsapp: 'call me' }, /digits/i);

  const saved = await gql(SAVE, { i: pageInput() });
  const page = saved.data?.saveLandingPage;
  check('page with offers saves and publishes', page?.status === 'approved', errOf(saved) ?? '');
  if (!page) throw new Error('save failed');
  pageIds.push(page.id);

  console.log('\n── 2. the public page ─────────────────────────────────────────');

  const PUB = `query($s:String!){ landingPage(slug:$s){
    id slug title defaultPhoneCode cities
    skus { code price { amount } }
    offers { qty total label } whatsapp thankYouMessage
    store { slug name }
    copy { submit } reviews { score }
  } }`;
  const live = (await gql(PUB, { s: slug }, false)).data?.landingPage;
  check('resolves publicly', Boolean(live));
  check(
    'offers come back sorted, with labels',
    JSON.stringify(live?.offers) ===
      JSON.stringify([
        { qty: 2, total: `${T2}.00`, label: 'Most popular' },
        { qty: 3, total: `${T3}.00`, label: null },
      ]),
    JSON.stringify(live?.offers),
  );
  check('WhatsApp is normalised to digits', live?.whatsapp === '966501234567', live?.whatsapp);
  check('thank-you message is public', live?.thankYouMessage?.startsWith('Thanks!'));
  check('reviews + copy overrides survive the save', live?.reviews?.score === '4.8' && live?.copy?.submit?.startsWith('Buy now'));
  check('no store link yet', live?.store === null);
  const flat = JSON.stringify(live);
  for (const leak of ['traderPrice', 'floor', 'merchantId', 'commission']) {
    check(`public payload carries no ${leak}`, !flat.includes(leak));
  }

  console.log('\n── 3. view beacon ─────────────────────────────────────────────');

  const VIEW = `mutation($id:String!){ trackLandingView(landingPageId:$id) }`;
  let counted = 0;
  for (let i = 0; i < 3; i++) {
    const r = await gql(VIEW, { id: live.id }, false, BROWSER);
    if (r.data?.trackLandingView === true) counted++;
  }
  check('three browser views are counted', counted === 3);
  const bot = await gql(VIEW, { id: live.id }, false, { 'user-agent': 'Googlebot/2.1' });
  check('a crawler view is dropped', bot.data?.trackLandingView === false);
  const junk = await gql(VIEW, { id: 'abc' }, false, BROWSER);
  check('a junk page id is dropped', junk.data?.trackLandingView === false);
  const ghost = await gql(VIEW, { id: '0000001' }, false, BROWSER);
  check('an unknown-but-well-formed id is accepted (inserts nothing at flush)', ghost.data?.trackLandingView === true);

  console.log('\n── 4. abandoned checkout → same-form order ────────────────────');

  const LEAD = `mutation($i:LandingLeadInput!){ captureLandingLead(input:$i) }`;
  const K1 = randomUUID();
  const phoneCode = live.defaultPhoneCode || '966';
  const city = live.cities[0] ?? '';
  const l1 = await gql(LEAD, { i: { landingPageId: live.id, sessionKey: K1, phoneCode, phone: '511111111', quantity: 1 } }, false, BROWSER);
  check('a phone-only lead is captured', l1.data?.captureLandingLead === true, errOf(l1) ?? '');
  const l1b = await gql(
    LEAD,
    { i: { landingPageId: live.id, sessionKey: K1, phoneCode, phone: '511111111', fullName: 'Lead One', city, address: '1 Road', skuCode: live.skus[0].code, quantity: 2 } },
    false,
    BROWSER,
  );
  check('re-sending the same form upserts', l1b.data?.captureLandingLead === true);
  const [{ n: k1rows }] = await conn.query('SELECT COUNT(*) n FROM landing_leads WHERE session_key = ?', [K1]);
  check('…into ONE row', k1rows === 1, String(k1rows));
  const badLead = await gql(LEAD, { i: { landingPageId: live.id, sessionKey: randomUUID(), phoneCode, phone: '12', quantity: 1 } }, false, BROWSER);
  check('a too-short phone is not a lead', badLead.data?.captureLandingLead === false);

  const verBefore = redisGet('ver:lp');
  const ORDER = `mutation($i:LandingOrderInput!){ submitLandingOrder(input:$i){ id duplicate } }`;
  const o1 = (
    await gql(
      ORDER,
      { i: { landingPageId: live.id, skuCode: live.skus[0].code, quantity: 2, fullName: 'Lead One', phoneCode, phone: '511111111', city, address: '1 Road', paymentMethod: 'cod', idempotencyKey: K1 } },
      false,
    )
  );
  const order1 = o1.data?.submitLandingOrder;
  check('the form places its order', Boolean(order1?.id), errOf(o1) ?? '');
  if (order1?.id) orderIds.push(order1.id);
  const [o1row] = await conn.query('SELECT primary_total, landing_page_id FROM orders WHERE id = ?', [order1?.id ?? 0]);
  check(
    'qty 2 is priced from the ladder, not unit × 2',
    o1row && Number(o1row.primary_total) === T2,
    `${o1row?.primary_total} vs ${T2} (singles ${P * 2})`,
  );
  const [lead1] = await conn.query('SELECT status, order_id FROM landing_leads WHERE session_key = ?', [K1]);
  check('the same form\'s lead is now converted', lead1?.status === 'converted' && String(lead1?.order_id) === String(order1?.id), JSON.stringify(lead1));
  const verAfter = redisGet('ver:lp');
  if (verBefore !== null) {
    check('an order did NOT flush every public page (ver:lp unchanged)', verBefore === verAfter, `${verBefore} → ${verAfter}`);
  }

  console.log('\n── 5. dashboard: convert + dismiss ────────────────────────────');

  const K2 = randomUUID();
  await gql(LEAD, { i: { landingPageId: live.id, sessionKey: K2, phoneCode, phone: '522222222', fullName: 'Lead Two', city, address: '2 Road', skuCode: live.skus[0].code, quantity: 3 } }, false, BROWSER);
  const K3 = randomUUID();
  await gql(LEAD, { i: { landingPageId: live.id, sessionKey: K3, phoneCode, phone: '533333333', quantity: 1 } }, false, BROWSER);

  const LEADS = `query($p:String){ landingLeads(landingPageId:$p, perPage:50){ rows { id phone fullName status orderId quantity varietyCode pageSlug } pageInfo { total } } }`;
  const leads = (await gql(LEADS, { p: live.id })).data?.landingLeads;
  check('the seller sees all three leads', leads?.pageInfo?.total === 3, JSON.stringify(leads?.pageInfo));
  const r2 = leads?.rows.find((r) => r.fullName === 'Lead Two');
  const r3 = leads?.rows.find((r) => r.phone.endsWith('533333333'));
  check('a lead shows its variety code', Boolean(r2?.varietyCode));

  const incomplete = await gql(`mutation($id:ID!){ convertLandingLead(id:$id){ orderId } }`, { id: r3?.id });
  check('converting a lead with no name/address is refused with a reason', /left before typing/i.test(errOf(incomplete) ?? ''), errOf(incomplete) ?? 'accepted!');

  const conv = await gql(`mutation($id:ID!){ convertLandingLead(id:$id){ orderId } }`, { id: r2?.id });
  const order2 = conv.data?.convertLandingLead?.orderId;
  check('a complete lead converts to an order', Boolean(order2), errOf(conv) ?? '');
  if (order2) orderIds.push(order2);
  const [o2row] = await conn.query('SELECT primary_total FROM orders WHERE id = ?', [order2 ?? 0]);
  check('…priced from the 3-piece rung', o2row && Number(o2row.primary_total) === T3, String(o2row?.primary_total));
  const conv2 = await gql(`mutation($id:ID!){ convertLandingLead(id:$id){ orderId } }`, { id: r2?.id });
  check('converting twice returns the same order', conv2.data?.convertLandingLead?.orderId === order2);
  // The customer finishing the very same form afterwards must not double-book.
  const late = await gql(
    ORDER,
    { i: { landingPageId: live.id, skuCode: live.skus[0].code, quantity: 3, fullName: 'Lead Two', phoneCode, phone: '522222222', city, address: '2 Road', paymentMethod: 'cod', idempotencyKey: K2 } },
    false,
  );
  check('the customer re-submitting that form gets the SAME order', late.data?.submitLandingOrder?.id === order2 && late.data?.submitLandingOrder?.duplicate === true, JSON.stringify(late.data ?? late.errors));

  const dis = await gql(`mutation($id:ID!){ dismissLandingLead(id:$id) }`, { id: r3?.id });
  check('a lead can be dismissed', dis.data?.dismissLandingLead === true, errOf(dis) ?? '');

  console.log('\n── 6. the funnel on the seller list ───────────────────────────');

  console.log('  …    waiting 11s for the view buffer to flush');
  await sleep(11_000);
  const ROWS = `query($u:String){ landingPages(userId:$u, search:"${TAG}", perPage:50){ rows { id slug views30d leads30d orders30d revenue30d openLeads storeVisible } } }`;
  const row = (await gql(ROWS, { u: merchant })).data?.landingPages?.rows?.find((r) => r.id === page.id);
  check('views30d counted the 3 browser views', row?.views30d === 3, JSON.stringify(row));
  check('leads30d counts captured checkouts (3)', row?.leads30d === 3);
  check('orders30d counts both orders', row?.orders30d === 2);
  check('revenue30d is the sum of both offer totals', Number(row?.revenue30d) === T2 + T3, row?.revenue30d);
  check('openLeads is 0 after convert + dismiss', row?.openLeads === 0);
  const [{ n: ghostRows }] = await conn.query("SELECT COUNT(*) n FROM landing_page_stats WHERE landing_page_id = '0000001'");
  check('the unknown page id inserted nothing', ghostRows === 0);

  console.log('\n── 7. duplicate + edit through the draft gate ─────────────────');

  const dup = await gql(`mutation($id:ID!){ duplicateLandingPage(id:$id){ id slug status } }`, { id: page.id });
  const copy = dup.data?.duplicateLandingPage;
  check('duplicate creates a pending copy on a fresh slug', copy?.status === 'pending' && copy?.slug === `${slug}-copy`, errOf(dup) ?? JSON.stringify(copy));
  if (copy?.id) pageIds.push(copy.id);
  const dupDetail = (await gql(`query($id:ID!){ landingPageDetail(id:$id){ offers { qty } whatsapp reviews { score } } }`, { id: copy?.id })).data?.landingPageDetail;
  check('the copy carries offers, WhatsApp and reviews', dupDetail?.offers?.length === 2 && dupDetail?.whatsapp === '966501234567' && dupDetail?.reviews?.score === '4.8');
  const copyPublic = (await gql(PUB, { s: copy?.slug ?? 'x' }, false)).data?.landingPage;
  check('the pending copy is NOT public', copyPublic === null);

  const edit = await gql(SAVE, {
    i: pageInput({ id: page.id, publish: false, offers: [{ qty: 2, total: `${T2 - 1}.00` }] }),
  });
  check('editing a live page lands as a draft', edit.data?.saveLandingPage?.hasDraftPending === true, errOf(edit) ?? '');
  const stillLive = (await gql(PUB, { s: slug }, false)).data?.landingPage;
  check('the live page keeps its old ladder until review', stillLive?.offers?.length === 2);
  const approve = await gql(`mutation($i:ReviewLandingPageInput!){ reviewLandingPage(input:$i){ hasDraftPending } }`, { i: { id: page.id, status: 'approved' } });
  check('approving the draft', approve.data?.reviewLandingPage?.hasDraftPending === false, errOf(approve) ?? '');
  const afterApprove = (await gql(PUB, { s: slug }, false)).data?.landingPage;
  check('the new ladder is live', afterApprove?.offers?.length === 1 && afterApprove.offers[0].total === `${T2 - 1}.00`, JSON.stringify(afterApprove?.offers));

  console.log('\n── 8. the merchant store ──────────────────────────────────────');

  const SAVE_STORE = `mutation($i:SaveStoreInput!){ saveStore(input:$i){ slug exists publicUrl active pages { id storeVisible storeSort } } }`;
  const storeSlug = `${TAG}-shop`;
  const settings = (await gql(`query($u:String){ storeSettings(merchantId:$u){ exists slug pages { id status } } }`, { u: merchant })).data?.storeSettings;
  const priorStore = settings?.exists ? settings : null;
  check('store settings load', Boolean(settings));

  const reserved = await gql(SAVE_STORE, { i: { merchantId: merchant, slug: 'admin', name: 'Shop X', brandColor: '#112233', locale: 'en', pages: [] } });
  check('a reserved store slug is refused', /reserved/i.test(errOf(reserved) ?? ''), errOf(reserved) ?? 'accepted!');
  const badColor = await gql(SAVE_STORE, { i: { merchantId: merchant, slug: storeSlug, name: 'Shop X', brandColor: 'red;}', locale: 'en', pages: [] } });
  check('a non-hex brand colour is refused', Boolean(errOf(badColor)));
  const badLogo = await gql(SAVE_STORE, { i: { merchantId: merchant, slug: storeSlug, name: 'Shop X', brandColor: '#112233', logoUrl: 'javascript:alert(1)', locale: 'en', pages: [] } });
  check('a javascript: logo URL is refused', /uploaded image/i.test(errOf(badLogo) ?? ''), errOf(badLogo) ?? 'accepted!');

  const ordering = [page.id, ...(settings?.pages ?? []).map((p) => p.id).filter((id) => id !== page.id)];
  const st = await gql(SAVE_STORE, {
    i: {
      merchantId: merchant,
      slug: storeSlug,
      name: 'Smoke Shop',
      tagline: 'Everything we sell, cash on delivery',
      about: 'A test store.',
      brandColor: '#0F766E',
      locale: 'en',
      whatsapp: '966501234567',
      pages: ordering.map((id) => ({ id, visible: id === page.id })),
    },
  });
  const saveRes = st.data?.saveStore;
  check('the store saves', saveRes?.exists === true && saveRes?.slug === storeSlug, errOf(st) ?? '');
  check('our page is first and visible', saveRes?.pages?.[0]?.id === page.id && saveRes.pages[0].storeVisible === true);

  const STORE_Q = `query($s:String!){ store(slug:$s){ slug name tagline brandColor products { slug title offerQty offerTotal { amount } price { amount } inStock } } }`;
  const pubStore = (await gql(STORE_Q, { s: storeSlug }, false)).data?.store;
  check('the store resolves publicly', pubStore?.name === 'Smoke Shop');
  check('brand colour is normalised to lowercase hex', pubStore?.brandColor === '#0f766e');
  check('it lists exactly the visible page', pubStore?.products?.length === 1 && pubStore.products[0].slug === slug, JSON.stringify(pubStore?.products?.map((p) => p.slug)));
  check('the card carries the best offer rung', pubStore?.products?.[0]?.offerQty === 2);
  check('the pending copy is not on the store', !pubStore?.products?.some((p) => p.slug === copy?.slug));
  check('store payload carries no merchant id', !JSON.stringify(pubStore).includes('merchant'));

  const linked = (await gql(PUB, { s: slug }, false)).data?.landingPage;
  check('the landing page now links back to the store', linked?.store?.slug === storeSlug);

  const off = await gql(`mutation($u:String!){ setStoreActive(merchantId:$u, active:false) }`, { u: merchant });
  check('staff can switch a store off', off.data?.setStoreActive === true, errOf(off) ?? '');
  check('a switched-off store is null publicly', (await gql(STORE_Q, { s: storeSlug }, false)).data?.store === null);
  check('…and the page drops its store link', (await gql(PUB, { s: slug }, false)).data?.landingPage?.store === null);
  check('an unknown store is null, not an error', (await gql(STORE_Q, { s: `${TAG}-nope` }, false)).data?.store === null);

  // Restore the merchant's real store if he had one before the test.
  if (priorStore) {
    await conn.query('UPDATE merchant_stores SET slug = ?, active = 1 WHERE merchant_id = ?', [priorStore.slug, merchant]);
  } else {
    await conn.query('DELETE FROM merchant_stores WHERE merchant_id = ? AND slug = ?', [merchant, storeSlug]);
  }
} catch (e) {
  console.log(`  FAIL  aborted: ${e.message}`);
  fail++;
} finally {
  console.log('\n── cleanup ────────────────────────────────────────────────────');
  for (const id of orderIds) {
    await conn.query('DELETE FROM order_items WHERE order_id = ?', [id]).catch(() => {});
    await conn.query('DELETE FROM orders WHERE id = ?', [id]).catch((e) => console.log('  warn  order cleanup:', e.message));
  }
  await conn.query('DELETE FROM landing_pages WHERE slug LIKE ?', [`${TAG}%`]);
  await conn.query('UPDATE landing_pages SET store_visible = 1 WHERE merchant_id = ?', [merchant]);
  console.log('  ok    removed the smoke rows');
  await conn.end();
}

console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
