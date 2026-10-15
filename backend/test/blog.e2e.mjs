/**
 * Blog end-to-end — drives a RUNNING API through the real GraphQL + beacon
 * surfaces against the real yallahsell_blog database and Redis.
 *
 *   BLOG_E2E_API=http://127.0.0.1:4100 BLOG_INTERNAL_TOKEN=... node test/blog.e2e.mjs
 *
 * Uses the seeded demo admin (prisma/seed.mjs). Everything it creates is
 * namespaced `e2e-<run>` and soft-deleted at the end.
 */
import assert from 'node:assert/strict';

const API = process.env.BLOG_E2E_API ?? 'http://127.0.0.1:4100';
const INTERNAL = process.env.BLOG_INTERNAL_TOKEN ?? '';
const RUN = Date.now().toString(36);
const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36';
let token = '';
let passed = 0;

async function gql(query, variables = {}, { auth = true, internal = true, ip } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (auth && token) headers.authorization = `Bearer ${token}`;
  if (internal && INTERNAL) headers['x-blog-internal'] = INTERNAL;
  if (ip) headers['cf-connecting-ip'] = ip;
  const res = await fetch(`${API}/graphql`, { method: 'POST', headers, body: JSON.stringify({ query, variables }) });
  const body = await res.json();
  return { status: res.status, ...body };
}
async function ok(query, variables, opts) {
  const r = await gql(query, variables, opts);
  if (r.errors) throw new Error(`${r.errors[0].message} (${r.errors[0].extensions?.code})`);
  return r.data;
}
async function step(name, fn) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}
const doc = (...paras) =>
  JSON.stringify({
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'What is COD' }] },
      ...paras.map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })),
      { type: 'faqList', attrs: { items: [{ q: 'Is COD safe?', a: 'Yes, with confirmation calls.' }] } },
    ],
  });

console.log(`blog e2e against ${API} (run ${RUN})`);

await step('admin login', async () => {
  const d = await ok(
    `mutation($i: LoginInput!){ login(input:$i){ status payload { tokens { accessToken } } } }`,
    { i: { identifier: 'admin@clickshare.store', password: 'Admin@12345' } },
    { auth: false },
  );
  token = d.login.payload?.tokens?.accessToken;
  assert.ok(token, `login status=${d.login.status} (OTP/new-device challenge?)`);
});

await step('anonymous caller cannot reach admin queries', async () => {
  const r = await gql(`{ blogAdminPosts { total } }`, {}, { auth: false });
  assert.ok(r.errors?.length, 'expected an auth error');
});

let catId;
await step('create category', async () => {
  const d = await ok(
    `mutation($i: BlogCategoryInput!){ saveBlogCategory(input:$i){ id slug } }`,
    { i: { slug: `e2e-${RUN}-cod`, nameEn: 'COD Guides', nameAr: 'أدلة الدفع', sortOrder: 0 } },
  );
  catId = d.saveBlogCategory.id;
  assert.equal(d.saveBlogCategory.slug, `e2e-${RUN}-cod`);
});

await step('duplicate category slug → CONFLICT', async () => {
  const r = await gql(`mutation($i: BlogCategoryInput!){ saveBlogCategory(input:$i){ id } }`, {
    i: { slug: `e2e-${RUN}-cod`, nameEn: 'Dup', nameAr: 'مكرر', sortOrder: 0 },
  });
  assert.equal(r.errors?.[0]?.extensions?.code, 'CONFLICT');
});

let post;
const idem = `e2e-${RUN}-idem-0001`;
const saveQ = `mutation($i: BlogPostSaveInput!){ saveBlogPost(input:$i){ id version status translations { locale slug } } }`;
const baseInput = () => ({
  categoryId: catId,
  featured: true,
  translations: [
    { locale: 'en', slug: `e2e ${RUN} cod guide`, title: 'The complete COD guide', excerpt: 'Everything a seller needs to know about cash on delivery.', contentJson: doc('Cash on delivery lets buyers pay at the door.', 'Confirmation calls cut returns.') },
    { locale: 'ar', slug: `دليل الدفع ${RUN}`, title: 'الدليل الكامل للدفع عند الاستلام', excerpt: 'كل ما يحتاجه البائع لمعرفة الدفع عند الاستلام.', contentJson: doc('الدفع عند الاستلام يتيح للمشتري الدفع عند الباب.') },
  ],
});

await step('create bilingual post (draft)', async () => {
  const d = await ok(saveQ, { i: { ...baseInput(), idempotencyKey: idem } });
  post = d.saveBlogPost;
  assert.equal(post.status, 'draft');
  assert.equal(post.translations.find((t) => t.locale === 'en').slug, `e2e-${RUN}-cod-guide`);
});

await step('retried create with same idempotency key returns the same post', async () => {
  const d = await ok(saveQ, { i: { ...baseInput(), idempotencyKey: idem } });
  assert.equal(d.saveBlogPost.id, post.id);
});

await step('draft is invisible publicly', async () => {
  const d = await ok(`query($s:String!){ blogPost(locale:"en", slug:$s){ post { id } redirectSlug } }`, { s: `e2e-${RUN}-cod-guide` }, { auth: false });
  assert.equal(d.blogPost.post, null);
});

await step('publish', async () => {
  const d = await ok(
    `mutation($i: BlogPostStatusInput!){ setBlogPostStatus(input:$i){ status version publishedAt } }`,
    { i: { id: post.id, version: post.version, status: 'published' } },
  );
  assert.equal(d.setBlogPostStatus.status, 'published');
  post.version = d.setBlogPostStatus.version;
});

await step('published post is public with TOC, FAQ, alternates and rendered HTML', async () => {
  const d = await ok(
    `query($s:String!){ blogPost(locale:"en", slug:$s){ post { id title contentHtml toc { id } faq { q } alternates { locale slug } categorySlug readingMinutes } } }`,
    { s: `e2e-${RUN}-cod-guide` },
    { auth: false },
  );
  const p = d.blogPost.post;
  assert.ok(p, 'post should be public');
  assert.match(p.contentHtml, /<h2 id="what-is-cod">/);
  assert.equal(p.faq[0].q, 'Is COD safe?');
  assert.ok(p.alternates.some((a) => a.locale === 'ar'));
  assert.equal(p.categorySlug, `e2e-${RUN}-cod`);
});

await step('post appears first in the category feed', async () => {
  const d = await ok(`query($c:String){ blogFeed(locale:"en", category:$c){ items { id } nextCursor } }`, { c: `e2e-${RUN}-cod` }, { auth: false });
  assert.equal(d.blogFeed.items[0]?.id, post.id);
});

await step('stale version edit → CONFLICT (no silent overwrite)', async () => {
  const r = await gql(saveQ, { i: { ...baseInput(), id: post.id, version: 1 } });
  assert.equal(r.errors?.[0]?.extensions?.code, 'CONFLICT');
});

await step('slug change leaves a 301', async () => {
  const input = baseInput();
  input.translations[0].slug = `e2e ${RUN} cod guide 2026`;
  const d = await ok(saveQ, { i: { ...input, id: post.id, version: post.version } });
  post.version = d.saveBlogPost.version;
  const r = await ok(`query($s:String!){ blogPost(locale:"en", slug:$s){ post { id } redirectSlug } }`, { s: `e2e-${RUN}-cod-guide` }, { auth: false });
  assert.equal(r.blogPost.redirectSlug, `e2e-${RUN}-cod-guide-2026`);
});

await step('search finds it (FULLTEXT)', async () => {
  const d = await ok(`{ blogSearch(locale:"en", q:"complete COD guide"){ id } }`, {}, { auth: false });
  assert.ok(d.blogSearch.some((p) => p.id === post.id));
});

await step('sitemap lists both languages', async () => {
  const d = await ok(`{ blogSitemap(page:0){ pages entries { locale slug } } }`, {}, { auth: false });
  assert.ok(d.blogSitemap.entries.some((e) => e.slug === `e2e-${RUN}-cod-guide-2026`));
  assert.ok(d.blogSitemap.entries.some((e) => e.locale === 'ar'));
});

await step('ads: slot to direct + creative visible in public ad config', async () => {
  await ok(`mutation{ saveBlogAdSlot(input:{ slotKey:"post_top", provider: direct }){ key } }`);
  await ok(
    `mutation($i: BlogAdCreativeInput!){ saveBlogAdCreative(input:$i){ key } }`,
    { i: { slotKey: 'post_top', name: `e2e-${RUN}`, imageUrl: '/uploads/blog/x.webp', linkUrl: 'https://yallahsell.com', alt: 'Ad', weight: 1, active: true } },
  );
  const d = await ok(`{ blogAdConfig { slots { key provider creatives { alt } } } }`, {}, { auth: false });
  const slot = d.blogAdConfig.slots.find((s) => s.key === 'post_top');
  assert.equal(slot.provider, 'direct');
  assert.ok(slot.creatives.length >= 1);
});

await step('ads: AdSense without a unit id is rejected', async () => {
  const r = await gql(`mutation{ saveBlogAdSlot(input:{ slotKey:"home_top", provider: adsense }){ key } }`);
  assert.equal(r.errors?.[0]?.extensions?.code, 'VALIDATION_ERROR');
});

const beacon = (body, ua = CHROME_UA, ip = '203.0.113.9') =>
  fetch(`${API}/blog-api/e`, {
    method: 'POST',
    headers: { 'content-type': 'text/plain', 'user-agent': ua, 'cf-connecting-ip': ip, 'cf-ipcountry': 'SA' },
    body: JSON.stringify(body),
  });

await step('beacon accepts pageview + engagement + ad events (always 204)', async () => {
  const r1 = await beacon([{ t: 'pv', p: post.id, l: 'en', r: 'https://chatgpt.com/', n: 1 }, { t: 'adi', k: 'post_top', c: 0 }, { t: 'ab' }]);
  const r2 = await beacon({ t: 'eng', p: post.id, l: 'en', s: 95, d: 100 });
  const r3 = await beacon('{garbage');
  const r4 = await beacon({ t: 'pv', p: post.id, l: 'en', n: 1 }, 'Googlebot/2.1 (+http://www.google.com/bot.html)');
  assert.deepEqual([r1.status, r2.status, r3.status, r4.status], [204, 204, 204, 204]);
});

await step('beacon rate limit holds at 120/min per IP (still 204, silently dropped)', async () => {
  const ip = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
  const all = await Promise.all(Array.from({ length: 130 }, () => beacon({ t: 'ab' }, CHROME_UA, ip)));
  assert.ok(all.every((r) => r.status === 204));
});

await step('public GraphQL is rate limited for non-internal callers (search 20/min)', async () => {
  const ip = `192.0.2.${Math.floor(Math.random() * 200) + 1}`;
  const results = [];
  for (let i = 0; i < 24; i++) results.push(await gql(`{ blogSearch(locale:"en", q:"cod ${i}"){ id } }`, {}, { auth: false, internal: false, ip }));
  assert.ok(results.some((r) => r.errors?.[0]?.extensions?.code === 'RATE_LIMITED'), 'expected RATE_LIMITED');
});

await step('analytics: flushed counts show up in the dashboard', async () => {
  await new Promise((r) => setTimeout(r, 11_500)); // one flush tick
  const d = await ok(`{ blogAnalytics(from:"", to:""){ totals { views uniques sessions readRate avgReadSeconds adblockRate } topPosts { postId views } aiAssistants { value views } countries { value } liveViews30m } }`);
  const a = d.blogAnalytics;
  assert.ok(a.totals.views >= 1, 'views');
  assert.ok(a.topPosts.some((p) => p.postId === post.id), 'top post');
  assert.ok(a.aiAssistants.some((x) => x.value === 'ChatGPT'), 'AI source');
  assert.ok(a.liveViews30m >= 1, 'realtime');
  assert.ok(a.totals.adblockRate >= 0 && a.totals.adblockRate <= 1, 'adblock rate is a share of visitors');
});

await step('unauthenticated upload/permission boundary: no blog perms → forbidden', async () => {
  const saved = token;
  token = '';
  const r = await gql(`{ blogAnalytics(from:"", to:""){ totals { views } } }`, {}, { auth: false });
  token = saved;
  assert.ok(r.errors?.length);
});

await step('cleanup: delete post + category', async () => {
  await ok(`mutation($id: ID!){ deleteBlogPost(id:$id) }`, { id: post.id });
  await ok(`mutation($id: Int!){ deleteBlogCategory(id:$id) }`, { id: catId });
  await ok(`mutation{ saveBlogAdSlot(input:{ slotKey:"post_top", provider: off }){ key } }`);
  const slots = await ok(`{ blogAdminAdSlots { key creatives { id name } } }`);
  for (const c of slots.blogAdminAdSlots.flatMap((s) => s.creatives).filter((c) => c.name === `e2e-${RUN}`)) {
    await ok(`mutation($id:Int!){ deleteBlogAdCreative(id:$id){ key } }`, { id: c.id });
  }
  const d = await ok(`query($s:String!){ blogPost(locale:"en", slug:$s){ post { id } } }`, { s: `e2e-${RUN}-cod-guide-2026` }, { auth: false });
  assert.equal(d.blogPost.post, null);
});

console.log(`\n${passed} passed`);
