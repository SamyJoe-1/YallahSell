/**
 * Merchant store (083/084) — end-to-end API test of the full storefront.
 *
 *   1. the public store document: products, categories, generated layout
 *   2. the home-page builder: every validation rule, a valid save, a reset
 *   3. the cart checkout: server pricing (quantity ladder), one order for a
 *      mixed cart, idempotent retry, and every refusal a crafted request can
 *      try (foreign page, unknown store, bad SKU, unpublished page, junk city)
 *
 * Runs against the demo store `yawar-shop` (merchant 322) unless STORE is set.
 *
 *   node scripts/store-smoke.mjs
 */
import dotenv from 'dotenv';
import mariadb from 'mariadb';
import { randomUUID } from 'node:crypto';

dotenv.config({ path: '.env', quiet: true });
const BASE = process.env.TEST_BASE ?? 'http://localhost:4000';
const STORE = process.env.STORE ?? 'yawar-shop';

let pass = 0,
  fail = 0;
const check = (name, ok, detail = '') => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${name}${ok ? '' : ` ${detail}`}`);
  ok ? pass++ : fail++;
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

const u = new URL(process.env.DATABASE_URL);
const conn = await mariadb.createConnection({
  host: u.hostname,
  port: Number(u.port || 3306),
  user: decodeURIComponent(u.username),
  password: decodeURIComponent(u.password),
  database: u.pathname.slice(1),
  bigIntAsNumber: true,
});
const login = await gql(
  `mutation($i:LoginInput!){login(input:$i){payload{tokens{accessToken}}}}`,
  { i: { identifier: process.env.TEST_EMAIL ?? 'admin@clickshare.store', password: process.env.TEST_PASSWORD ?? 'Admin@12345' } },
  false,
);
token = login.data?.login?.payload?.tokens?.accessToken ?? '';
if (!token) {
  console.error('login failed');
  process.exit(1);
}

const STORE_Q = `query($s:String!){ store(slug:$s){
  slug name locale
  products { pageId slug title categoryId skuCount defaultSkuCode countryCode offers { qty total } price { amount currencyCode } }
  categories { id slug name count }
  layout { generated announcement heroSlides { image } features { title } sections { type categoryId title } buttonColor accentColor testimonials { name } socials { instagram } }
} }`;
const orderIds = [];

try {
  console.log('\n── 1. the public store ────────────────────────────────────────');
  const store = (await gql(STORE_Q, { s: STORE }, false)).data?.store;
  check('store resolves publicly', Boolean(store));
  if (!store) throw new Error('no store');
  check('has products', store.products.length > 0);
  check('has categories derived from its products', store.categories.length > 0);
  check(
    'every category count matches its products',
    store.categories.every((c) => c.count === store.products.filter((p) => p.categoryId === c.id).length),
  );
  const merchantId = String(
    (await conn.query('SELECT merchant_id FROM merchant_stores WHERE slug = ?', [STORE]))[0].merchant_id,
  );
  const settings = (
    await gql(
      `query($u:String){ storeSettings(merchantId:$u){ slug name mark tagline about logoUrl bannerUrl brandColor locale whatsapp pages { id storeVisible } } }`,
      { u: merchantId },
    )
  ).data.storeSettings;
  const wasGenerated = store.layout.generated;
  check('the default layout opens with best sellers', store.layout.sections[0]?.type === 'best_sellers');
  check('the default layout invents no testimonials', store.layout.testimonials.length === 0);
  check(
    'one category row per category',
    store.layout.sections.filter((s) => s.type === 'category_row').length === Math.min(8, store.categories.length) || !wasGenerated,
  );
  const flat = JSON.stringify(store);
  for (const leak of ['traderPrice', 'floor', 'merchantId', 'commission']) {
    check(`store payload carries no ${leak}`, !flat.includes(leak));
  }

  console.log('\n── 2. the home-page builder ───────────────────────────────────');
  const SAVE = `mutation($i:SaveStoreInput!){ saveStore(input:$i){ layout { generated sections { type } heroSlides { href } } } }`;
  const base = {
    merchantId,
    slug: settings.slug,
    name: settings.name,
    mark: settings.mark ?? undefined,
    tagline: settings.tagline ?? undefined,
    about: settings.about ?? undefined,
    logoUrl: settings.logoUrl ?? undefined,
    bannerUrl: settings.bannerUrl ?? undefined,
    brandColor: settings.brandColor,
    locale: settings.locale,
    whatsapp: settings.whatsapp ?? undefined,
    pages: settings.pages.map((p) => ({ id: p.id, visible: p.storeVisible })),
  };
  const img = store.products[0].slug && (await conn.query(
    "SELECT JSON_UNQUOTE(JSON_EXTRACT(images,'$[0].url')) url FROM landing_pages WHERE slug = ?",
    [store.products[0].slug],
  ))[0].url;
  const layout = (over = {}) => ({
    announcement: 'Free delivery today',
    heroSlides: [{ image: img, title: 'Big sale', cta: 'Shop', href: `/s/${STORE}/c/all` }],
    features: [{ icon: 'truck', title: 'Fast', sub: 'Everywhere' }],
    sections: [
      { type: 'best_sellers', limit: 4 },
      { type: 'banner', banners: [{ image: img, title: 'Promo', href: `/s/${STORE}/c/all` }] },
      { type: 'category_row', categoryId: store.categories[0].id },
      { type: 'testimonials', title: 'Reviews' },
    ],
    testimonials: [{ name: 'Sara', text: 'Great shop', rating: 5 }],
    socials: { instagram: 'https://instagram.com/test' },
    buttonColor: '#111827',
    accentColor: '#F59E0B',
    ...over,
  });
  const refuse = async (name, over, re) => {
    const r = await gql(SAVE, { i: { ...base, layout: layout(over) } });
    check(name, re.test(errOf(r) ?? ''), errOf(r) ?? 'accepted!');
  };
  await refuse('a javascript: link is refused', { heroSlides: [{ image: img, href: 'javascript:alert(1)' }] }, /inside your store/i);
  await refuse('a link into ANOTHER store is refused', { heroSlides: [{ image: img, href: '/s/other-shop' }] }, /inside your store/i);
  await refuse('a plain http image is refused', { heroSlides: [{ image: 'http://evil.test/x.png' }] }, /uploaded image/i);
  await refuse('a category row for a foreign category is refused', { sections: [{ type: 'category_row', categoryId: 999999 }] }, /category/i);
  await refuse('a banner with no image is refused', { sections: [{ type: 'banner', banners: [] }] }, /needs an image/i);
  await refuse('a non-https social link is refused', { socials: { instagram: 'instagram.com/x' } }, /https/i);
  const badHex = await gql(SAVE, { i: { ...base, layout: layout({ buttonColor: 'red;}' }) } });
  check('a non-hex colour is refused', Boolean(errOf(badHex)));

  // 089 — the content blocks.
  await refuse('a 3-banner row with 2 images is refused', { sections: [{ type: 'triple_banner', banners: [{ image: img }, { image: img }] }] }, /exactly 3/i);
  await refuse('a slideshow with 7 images is refused', { sections: [{ type: 'slider', banners: Array.from({ length: 7 }, () => ({ image: img })) }] }, /1 to 6/i);
  await refuse('a countdown without an end date is refused', { sections: [{ type: 'countdown', title: 'Sale' }] }, /end date/i);
  await refuse('an FAQ without answers is refused', { sections: [{ type: 'faq', faq: [{ q: 'Q?', a: ' ' }] }] }, /question/i);
  await refuse('a text block with nothing in it is refused', { sections: [{ type: 'rich_text' }] }, /title or some text/i);
  await refuse('a countdown button link outside the store is refused', { sections: [{ type: 'countdown', endsAt: new Date(Date.now() + 864e5).toISOString(), cta: 'Go', href: 'javascript:alert(1)' }] }, /inside your store/i);
  await refuse('images on a text block are refused', { sections: [{ type: 'rich_text', title: 'Hi', banners: [{ image: img }] }] }, /does not take images/i);
  const blocks = await gql(SAVE.replace('sections { type }', 'sections { type text faq { q a } endsAt cta href banners { image } }'), {
    i: {
      ...base,
      layout: layout({
        sections: [
          { type: 'slider', banners: [{ image: img }, { image: img }] },
          { type: 'triple_banner', banners: [{ image: img }, { image: img }, { image: img }] },
          { type: 'brands', title: 'Brands', banners: [{ image: img, href: `/s/${STORE}/c/all` }] },
          { type: 'image_tiles', banners: [{ image: img, title: 'Tile' }] },
          { type: 'story', title: 'Story', text: 'Para one.\n\nPara two.', banners: [{ image: img, cta: 'Shop', href: `/s/${STORE}/c/all` }] },
          { type: 'rich_text', title: 'About', text: 'Hello' },
          { type: 'faq', faq: [{ q: 'How do I pay?', a: 'Cash on delivery.' }] },
          { type: 'countdown', title: 'Sale', endsAt: new Date(Date.now() + 864e5).toISOString(), cta: 'Shop', href: `/s/${STORE}/c/all` },
          { type: 'product_tabs', limit: 8 },
        ],
      }),
    },
  });
  const secs = blocks.data?.saveStore?.layout?.sections ?? [];
  check('all nine new blocks save', secs.length === 9, errOf(blocks) ?? JSON.stringify(secs.map((x) => x.type)));
  check('story keeps its text', secs[4]?.text === 'Para one.\n\nPara two.');
  check('FAQ entries are kept', secs[6]?.faq?.[0]?.a === 'Cash on delivery.');
  check('countdown keeps its date and button', Boolean(secs[7]?.endsAt) && secs[7]?.cta === 'Shop');
  const pubBlocks = (await gql(`query($s:String!){ store(slug:$s){ layout { sections { type faq { q } endsAt } } } }`, { s: STORE }, false)).data.store.layout.sections;
  check('the public store serves the new blocks', pubBlocks.some((x) => x.type === 'faq' && x.faq?.length === 1) && pubBlocks.some((x) => x.type === 'countdown' && x.endsAt));

  const ok = await gql(SAVE, { i: { ...base, layout: layout() } });
  check('a valid layout saves', ok.data?.saveStore?.layout?.generated === false, errOf(ok) ?? '');
  // The public document is cached; the save bumped the namespace.
  const pub = (await gql(STORE_Q, { s: STORE }, false)).data.store.layout;
  check('the public store serves the saved layout', pub.generated === false && pub.announcement === 'Free delivery today');
  check('section order is kept', JSON.stringify(pub.sections.map((s) => s.type)) === JSON.stringify(['best_sellers', 'banner', 'category_row', 'testimonials']));
  check('colours are normalised to lowercase hex', pub.buttonColor === '#111827' && pub.accentColor === '#f59e0b');
  check('testimonials and socials are public', pub.testimonials.length === 1 && pub.socials.instagram === 'https://instagram.com/test');

  const keep = await gql(SAVE, { i: { ...base } });
  check('saving WITHOUT a layout keeps the saved one', keep.data?.saveStore?.layout?.generated === false, errOf(keep) ?? '');
  const reset = await gql(SAVE, { i: { ...base, resetLayout: true } });
  check('reset goes back to the generated layout', reset.data?.saveStore?.layout?.generated === true, errOf(reset) ?? '');

  console.log('\n── 2a0. editor live preview (088) ─────────────────────────────');
  const PREVIEW_Q = `query($u:String){ storePreview(merchantId:$u){ slug theme products { slug } layout { generated } } }`;
  const pv = await gql(PREVIEW_Q, { u: merchantId });
  check('storePreview returns the store document', pv.data?.storePreview?.slug === STORE, errOf(pv) ?? '');
  check('storePreview carries the products', (pv.data?.storePreview?.products?.length ?? 0) === store.products.length);
  // Still in review = hidden from the public query, but the editor must preview it.
  await conn.query('UPDATE merchant_stores SET active = 0 WHERE slug = ?', [STORE]);
  const pvHidden = await gql(PREVIEW_Q, { u: merchantId });
  check('storePreview works while the store is in review', pvHidden.data?.storePreview?.slug === STORE, errOf(pvHidden) ?? '');
  await conn.query('UPDATE merchant_stores SET active = 1 WHERE slug = ?', [STORE]);
  const pvAnon = await gql(PREVIEW_Q, { u: merchantId }, false);
  check('storePreview refuses anonymous callers', Boolean(errOf(pvAnon)));

  console.log('\n── 2a. themes (087) ───────────────────────────────────────────');
  const THEME_SAVE = `mutation($i:SaveStoreInput!){ saveStore(input:$i){ theme } }`;
  const themeBefore = (await gql(`query($u:String){ storeSettings(merchantId:$u){ theme } }`, { u: merchantId })).data
    .storeSettings.theme;
  const badTheme = await gql(THEME_SAVE, { i: { ...base, theme: 'hacker' } });
  check('an unknown theme is refused', Boolean(errOf(badTheme)), errOf(badTheme) ?? 'accepted!');
  const setTheme = await gql(THEME_SAVE, { i: { ...base, theme: 'coral' } });
  check('a listed theme saves', setTheme.data?.saveStore?.theme === 'coral', errOf(setTheme) ?? '');
  const pubTheme = (await gql(`query($s:String!){ store(slug:$s){ theme } }`, { s: STORE }, false)).data.store.theme;
  check('the public store serves the new theme', pubTheme === 'coral', pubTheme);
  const keepTheme = await gql(THEME_SAVE, { i: { ...base } });
  check('saving WITHOUT a theme keeps the saved one', keepTheme.data?.saveStore?.theme === 'coral', errOf(keepTheme) ?? '');
  await gql(THEME_SAVE, { i: { ...base, theme: themeBefore } });

  console.log('\n── 2b. the My Store hub (085) ─────────────────────────────────');
  const HUB = `query($u:String){ storeSettings(merchantId:$u){
    pixels { platform id }
    categories { id visible }
    pages { id storeVisible storeSort }
    stats { views30d orders30d leads30d openLeads livePages pendingPages revenue30d { amount currencyCode } }
  } }`;
  const hub0 = (await gql(HUB, { u: merchantId })).data?.storeSettings;
  check('hub stats load', typeof hub0?.stats?.views30d === 'number' && hub0.stats.livePages >= 1, JSON.stringify(hub0?.stats));
  check('revenue is per currency', Array.isArray(hub0?.stats?.revenue30d));
  const px = await gql(SAVE, { i: { ...base, pixels: [{ platform: 'meta', id: '1234567890123456' }] } });
  check('store pixels save', !errOf(px), errOf(px) ?? '');
  const pubPx = (await gql(`query($s:String!){ store(slug:$s){ pixels { platform id } } }`, { s: STORE }, false)).data?.store?.pixels;
  check('store pixels are public on the store', pubPx?.length === 1 && pubPx[0].platform === 'meta');
  const badPx = await gql(SAVE, { i: { ...base, pixels: [{ platform: 'ga4', id: '1234567890123456' }] } });
  check('a malformed store pixel is refused', Boolean(errOf(badPx)));
  const keepPx = await gql(SAVE, { i: { ...base } });
  check(
    'saving without pixels keeps them',
    !errOf(keepPx) && (await gql(HUB, { u: merchantId })).data.storeSettings.pixels.length === 1,
  );
  await gql(SAVE, { i: { ...base, pixels: [] } });

  const cats = hub0.categories;
  if (cats.length >= 2) {
    const reordered = [...cats].reverse().map((c, i) => ({ id: c.id, visible: i !== 0 }));
    const sc = await gql(`mutation($i:StoreCategoriesInput!){ setStoreCategories(input:$i) }`, {
      i: { merchantId, categories: reordered },
    });
    check('category prefs save', sc.data?.setStoreCategories === true, errOf(sc) ?? '');
    const pubCats = (await gql(STORE_Q, { s: STORE }, false)).data.store.categories.map((c) => c.id);
    check('a hidden category leaves the public store', !pubCats.includes(reordered[0].id));
    check(
      'categories follow the saved order',
      JSON.stringify(pubCats) === JSON.stringify(reordered.slice(1).map((c) => c.id)),
      JSON.stringify(pubCats),
    );
    const settingsCats = (await gql(HUB, { u: merchantId })).data.storeSettings.categories;
    check(
      'the hub still lists the hidden one, marked hidden',
      settingsCats.some((c) => c.id === reordered[0].id && c.visible === false),
    );
    await gql(`mutation($i:StoreCategoriesInput!){ setStoreCategories(input:$i) }`, {
      i: { merchantId, categories: cats.map((c) => ({ id: c.id, visible: true })) },
    });
  }

  const pages0 = hub0.pages;
  const hidden = pages0.find((p) => p.storeVisible) ?? pages0[0];
  const sp = await gql(`mutation($i:StorePagesInput!){ setStorePages(input:$i) }`, {
    i: { merchantId, pages: pages0.map((p) => ({ id: p.id, visible: p.id === hidden.id ? false : p.storeVisible })) },
  });
  check('one-click hide of a product saves', sp.data?.setStorePages === true, errOf(sp) ?? '');
  const ids = (await gql(STORE_Q, { s: STORE }, false)).data.store.products.map((p) => p.pageId);
  check('the hidden product leaves the public store', !ids.includes(hidden.id));
  const foreignPage = (
    await conn.query('SELECT id, store_visible FROM landing_pages WHERE merchant_id <> ? AND deleted_at IS NULL LIMIT 1', [
      merchantId,
    ])
  )[0];
  if (foreignPage) {
    await gql(`mutation($i:StorePagesInput!){ setStorePages(input:$i) }`, {
      i: { merchantId, pages: [{ id: foreignPage.id, visible: !foreignPage.store_visible }] },
    });
    const after = (await conn.query('SELECT store_visible FROM landing_pages WHERE id = ?', [foreignPage.id]))[0];
    check("another seller's page cannot be toggled", after.store_visible === foreignPage.store_visible);
  }
  await gql(`mutation($i:StorePagesInput!){ setStorePages(input:$i) }`, {
    i: { merchantId, pages: pages0.map((p) => ({ id: p.id, visible: p.storeVisible })) },
  });

  const leadsScoped = (
    await gql(`query($m:String){ landingLeads(merchantId:$m, perPage:100){ pageInfo { total } } }`, { m: merchantId })
  ).data?.landingLeads;
  const [{ n: leadCount }] = await conn.query('SELECT COUNT(*) n FROM landing_leads WHERE merchant_id = ?', [merchantId]);
  check(
    'staff can scope abandoned checkouts to one merchant',
    leadsScoped?.pageInfo?.total === leadCount,
    `${leadsScoped?.pageInfo?.total} vs ${leadCount}`,
  );

  console.log('\n── 3. the cart checkout ───────────────────────────────────────');
  const ORDER = `mutation($i:StoreOrderInput!){ submitStoreOrder(input:$i){ orderIds total currencyCode duplicate } }`;
  const geo = (await gql(`query($s:String!){ landingPage(slug:$s){ cities defaultPhoneCode } }`, { s: store.products[0].slug }, false)).data.landingPage;
  const buyable = store.products.filter((p) => p.defaultSkuCode);
  const a = buyable.find((p) => p.offers.some((o) => o.qty === 2)) ?? buyable[0];
  const b = buyable.find((p) => p.pageId !== a.pageId) ?? null;
  const customer = {
    storeSlug: STORE,
    fullName: 'Store Smoke',
    phoneCode: geo.defaultPhoneCode,
    // 103 — fresh per run: the per-phone daily cap would otherwise trip re-runs.
    phone: `5${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`,
    city: geo.cities[0],
    address: '1 Smoke Street',
  };
  const items = [
    { landingPageId: a.pageId, skuCode: a.defaultSkuCode, quantity: 2 },
    ...(b ? [{ landingPageId: b.pageId, skuCode: b.defaultSkuCode, quantity: 1 }] : []),
  ];
  const rung = a.offers.find((o) => o.qty === 2);
  const expected =
    (rung ? Number(rung.total) : Number(a.price.amount) * 2) + (b ? Number(b.price.amount) : 0);

  const key = randomUUID();
  const first = await gql(ORDER, { i: { ...customer, idempotencyKey: key, items } }, false);
  const res = first.data?.submitStoreOrder;
  check('a cart checks out', Boolean(res?.orderIds?.length), errOf(first) ?? '');
  if (res) orderIds.push(...res.orderIds);
  check('one order for a single-type cart', res?.orderIds?.length === 1);
  check(`total is server-priced with the ladder (${expected.toFixed(2)})`, Number(res?.total) === expected, res?.total);
  if (res?.orderIds?.[0]) {
    const [o] = await conn.query('SELECT primary_total, extra_json FROM orders WHERE id = ?', [res.orderIds[0]]);
    check('the order row carries that total', Number(o.primary_total) === expected, String(o.primary_total));
    const extra = typeof o.extra_json === 'string' ? JSON.parse(o.extra_json) : o.extra_json;
    check('attributed to the store', extra?.source === 'store' && extra?.store === STORE);
    const lines = await conn.query("SELECT COUNT(*) n FROM order_items WHERE order_id = ? AND kind = 'primary'", [res.orderIds[0]]);
    check('one primary line per cart line', lines[0].n === items.length, String(lines[0].n));
  }
  const again = (await gql(ORDER, { i: { ...customer, idempotencyKey: key, items } }, false)).data?.submitStoreOrder;
  check('a retry with the same key returns the SAME order', again?.duplicate === true && JSON.stringify(again.orderIds) === JSON.stringify(res?.orderIds));

  const refuseOrder = async (name, input, re) => {
    const r = await gql(ORDER, { i: { ...customer, idempotencyKey: randomUUID(), items, ...input } }, false);
    check(name, re.test(errOf(r) ?? ''), errOf(r) ?? `accepted! ${JSON.stringify(r.data)}`);
    if (r.data?.submitStoreOrder) orderIds.push(...r.data.submitStoreOrder.orderIds);
  };
  await refuseOrder('an unknown store is refused', { storeSlug: 'no-such-store-x' }, /not available/i);
  const foreign = (await conn.query(
    "SELECT id FROM landing_pages WHERE status='approved' AND deleted_at IS NULL AND merchant_id <> ? LIMIT 1",
    [merchantId],
  ))[0];
  if (foreign) {
    await refuseOrder(
      "another seller's page is refused",
      { items: [{ landingPageId: foreign.id, skuCode: a.defaultSkuCode, quantity: 1 }] },
      /no longer available/i,
    );
  }
  await refuseOrder('a SKU code not on the page is refused', { items: [{ landingPageId: a.pageId, skuCode: 'NOPE-1', quantity: 1 }] }, /available option/i);
  const pending = (await conn.query(
    "SELECT id FROM landing_pages WHERE status <> 'approved' AND deleted_at IS NULL AND merchant_id = ? LIMIT 1",
    [merchantId],
  ))[0];
  if (pending) {
    await refuseOrder('an unpublished page is refused', { items: [{ landingPageId: pending.id, skuCode: a.defaultSkuCode, quantity: 1 }] }, /no longer available/i);
  }
  await refuseOrder('a city outside the list is refused', { city: 'Atlantis' }, /city/i);
  const tooMany = await gql(ORDER, { i: { ...customer, idempotencyKey: randomUUID(), items: [{ ...items[0], quantity: 99 }] } }, false);
  check('a quantity above 20 is refused by validation', Boolean(errOf(tooMany)));
} catch (e) {
  console.log(`  FAIL  aborted: ${e.message}`);
  fail++;
} finally {
  for (const id of orderIds) {
    await conn.query('DELETE FROM order_items WHERE order_id = ?', [id]).catch(() => {});
    await conn.query('DELETE FROM orders WHERE id = ?', [id]).catch((e) => console.log('  warn', e.message));
  }
  console.log(`\n  cleanup: removed ${orderIds.length} test order(s)`);
  await conn.end();
}
console.log(`\n${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
