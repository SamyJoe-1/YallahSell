/**
 * DEV ONLY — fills the blog with bilingual demo articles through the real
 * GraphQL API (so it exercises the same validation + rendering path editors
 * use). Never run against production.
 *
 *   BLOG_SEED_API=http://127.0.0.1:4000 node scripts/blog-seed-demo.mjs
 *   BLOG_SEED_API=http://127.0.0.1:4000 node scripts/blog-seed-demo.mjs --remove
 *
 * Signs in as the seeded demo admin (prisma/seed.mjs).
 */
const API = process.env.BLOG_SEED_API ?? 'http://127.0.0.1:4000';
let token = '';
async function gql(query, variables = {}) {
  const res = await fetch(`${API}/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ query, variables }),
  });
  const b = await res.json();
  if (b.errors) throw new Error(b.errors.map((e) => e.message).join('; '));
  return b.data;
}
const login = await gql(`mutation($i: LoginInput!){ login(input:$i){ payload { tokens { accessToken } } } }`, {
  i: { identifier: 'admin@clickshare.store', password: 'Admin@12345' },
});
token = login.login.payload.tokens.accessToken;

const CATS = [
  { slug: 'dropshipping', nameEn: 'Dropshipping', nameAr: 'الدروبشيبينغ', descriptionEn: 'Sourcing, pricing and scaling a dropshipping store in the Gulf and MENA.', descriptionAr: 'التوريد والتسعير وتوسيع متجر الدروبشيبينغ في الخليج والشرق الأوسط.' },
  { slug: 'cod-operations', nameEn: 'COD Operations', nameAr: 'عمليات الدفع عند الاستلام', descriptionEn: 'Confirmation calls, delivery rates and returns — the operations side of cash on delivery.', descriptionAr: 'مكالمات التأكيد ونسب التوصيل والمرتجعات — الجانب التشغيلي للدفع عند الاستلام.' },
  { slug: 'marketing', nameEn: 'Marketing', nameAr: 'التسويق', descriptionEn: 'Ads, landing pages and creatives that sell in Arabic-speaking markets.', descriptionAr: 'الإعلانات وصفحات الهبوط والتصاميم التي تبيع في الأسواق العربية.' },
];

/** Slots → [desktop file, mobile file | null, link, alt]. Images: `node blog/scripts/demo-ads.mjs`. */
const AD_DEMO = {
  home_top: ['home_top', 'home_top-m', 'Sell online with zero stock'],
  home_infeed: ['home_infeed', null, 'Your products, delivered and paid at the door'],
  home_sidebar: ['home_sidebar', null, 'Launch your COD store this week'],
  post_top: ['post_top', 'post_top-m', 'Confirm more COD orders'],
  post_incontent_1: ['post_incontent_1', 'post_incontent_1-m', 'Turn orders into cash'],
  post_incontent_2: ['post_incontent_2', 'post_incontent_2-m', 'Winning products, ready to ship'],
  post_sidebar: ['post_sidebar', null, 'Dropshipping without the headaches'],
  post_bottom: ['post_bottom', 'post_bottom-m', 'Ready to start selling?'],
  category_top: ['category_top', 'category_top-m', 'Scale your COD store'],
  mobile_anchor: ['mobile_anchor', null, 'Sell with zero stock'],
};
const DEMO_AD_PREFIX = 'Demo — ';

async function removeDemoAds() {
  const slots = (await gql(`{ blogAdminAdSlots { key creatives { id name } } }`)).blogAdminAdSlots;
  let n = 0;
  for (const slot of slots) {
    for (const c of slot.creatives.filter((x) => x.name.startsWith(DEMO_AD_PREFIX))) {
      await gql(`mutation($id:Int!){ deleteBlogAdCreative(id:$id){ key } }`, { id: c.id });
      n++;
    }
    if (AD_DEMO[slot.key]) {
      await gql(`mutation($i: BlogAdSlotInput!){ saveBlogAdSlot(input:$i){ key } }`, { i: { slotKey: slot.key, provider: 'off', adsenseSlotId: null } });
    }
  }
  return n;
}

async function seedDemoAds() {
  await removeDemoAds(); // idempotent: rebuild from scratch
  for (const [key, [desk, mob, alt]] of Object.entries(AD_DEMO)) {
    await gql(`mutation($i: BlogAdSlotInput!){ saveBlogAdSlot(input:$i){ key } }`, { i: { slotKey: key, provider: 'direct', adsenseSlotId: null } });
    await gql(`mutation($i: BlogAdCreativeInput!){ saveBlogAdCreative(input:$i){ key } }`, {
      i: {
        slotKey: key,
        name: `${DEMO_AD_PREFIX}${key}`,
        imageUrl: `/uploads/blog/demo-ad-${desk}.webp`,
        mobileImageUrl: mob ? `/uploads/blog/demo-ad-${mob}.webp` : null,
        linkUrl: 'https://yallahsell.com',
        alt,
        weight: 1,
        active: true,
      },
    });
  }
  console.log(`demo ads: ${Object.keys(AD_DEMO).length} placements set to Direct with a demo creative each`);
}

if (process.argv.includes('--ads-only')) {
  await seedDemoAds();
  process.exit(0);
}

if (process.argv.includes('--remove')) {
  const removed = await removeDemoAds();
  console.log(`removed ${removed} demo ad creatives; demo placements set back to Off`);
  const cats = (await gql(`{ blogAdminCategories { id slug } }`)).blogAdminCategories.filter((c) => CATS.some((d) => d.slug === c.slug));
  for (const c of cats) {
    let cursor = null;
    do {
      const r = await gql(`query($c:Int,$k:String){ blogAdminPosts(categoryId:$c, cursor:$k){ items { id } nextCursor } }`, { c: c.id, k: cursor });
      for (const p of r.blogAdminPosts.items) await gql(`mutation($id:ID!){ deleteBlogPost(id:$id) }`, { id: p.id });
      cursor = r.blogAdminPosts.nextCursor;
    } while (cursor);
    await gql(`mutation($id:Int!){ deleteBlogCategory(id:$id) }`, { id: c.id });
  }
  console.log(`removed ${cats.length} demo categories and their posts`);
  process.exit(0);
}

const txt = (text, marks) => ({ type: 'text', text, ...(marks ? { marks } : {}) });
const p = (...c) => ({ type: 'paragraph', content: c.map((x) => (typeof x === 'string' ? txt(x) : x)) });
const h = (level, t) => ({ type: 'heading', attrs: { level }, content: [txt(t)] });
const ul = (...items) => ({ type: 'bulletList', content: items.map((i) => ({ type: 'listItem', content: [p(i)] })) });
const ol = (...items) => ({ type: 'orderedList', content: items.map((i) => ({ type: 'listItem', content: [p(i)] })) });
const faq = (...items) => ({ type: 'faqList', attrs: { items } });
const table = (head, ...rows) => ({
  type: 'table',
  content: [
    { type: 'tableRow', content: head.map((c) => ({ type: 'tableHeader', content: [p(c)] })) },
    ...rows.map((r) => ({ type: 'tableRow', content: r.map((c) => ({ type: 'tableCell', content: [p(c)] })) })),
  ],
});
const doc = (...content) => JSON.stringify({ type: 'doc', content });

const catIds = {};
const existing = (await gql(`{ blogAdminCategories { id slug } }`)).blogAdminCategories;
for (const [i, c] of CATS.entries()) {
  const found = existing.find((e) => e.slug === c.slug);
  const r = await gql(`mutation($i: BlogCategoryInput!){ saveBlogCategory(input:$i){ id } }`, {
    i: { ...c, id: found?.id ?? null, sortOrder: i },
  });
  catIds[c.slug] = r.saveBlogCategory.id;
}

const longBody = (topic) =>
  doc(
    p(`Most sellers underestimate how much of their margin is decided after the order is placed. This guide breaks ${topic} into the steps that actually move the numbers.`),
    h(2, 'Why it matters'),
    p('In cash-on-delivery markets, an order is a promise, not revenue. Between the click and the cash sit a confirmation call, a courier and a customer who can still say no at the door.'),
    p('Every percentage point of delivery rate you win back drops almost entirely to profit, because the ad spend that bought the order is already paid.'),
    { type: 'callout', content: [p(txt('Rule of thumb: ', [{ type: 'bold' }]), 'a 10-point lift in delivery rate is usually worth more than a 20% cut in cost per order.')] },
    h(2, 'The numbers to track weekly'),
    table(['Metric', 'Healthy', 'Warning'], ['Confirmation rate', '≥ 70%', '< 55%'], ['Delivery rate', '≥ 65%', '< 50%'], ['Return rate', '≤ 15%', '> 25%']),
    h(2, 'A step-by-step playbook'),
    ol('Call every order within 30 minutes — intent decays fast.', 'Confirm the address with a landmark, not just a street name.', 'Send a WhatsApp reminder the day before delivery.', 'Re-attempt failed deliveries within 24 hours.'),
    h(3, 'Scripts that work'),
    p('Keep the confirmation call under ninety seconds. Restate the product, the price including delivery, and the delivery window — then stop talking.'),
    { type: 'blockquote', content: [p('The best confirmation call sounds like customer service, not sales.')] },
    h(2, 'Common mistakes'),
    ul('Scaling ad spend before the call centre can keep up.', 'Hiding the delivery fee until the call.', 'Treating every rejected order as fraud.'),
    p('Fix these first; they are cheaper than any new creative. For a full walkthrough of the platform side, see ', txt('how YallahSell handles fulfillment', [{ type: 'link', attrs: { href: 'https://yallahsell.com/services' } }]), '.'),
    h(2, 'Next steps'),
    p('Pick one metric from the table above, measure it for a week, and change one thing. Then measure again.'),
    faq({ q: 'What is a good delivery rate for COD?', a: 'Above 65% is healthy in most Gulf markets; top operators sustain 75%+ with fast confirmation calls.' }, { q: 'Should I charge for delivery?', a: 'Show it upfront. A surprise fee at the door is the most common reason for refusal.' }),
  );

const arBody = doc(
  p('يقلل معظم البائعين من حجم الهامش الذي يتحدد بعد تقديم الطلب. يقسّم هذا الدليل العملية إلى خطوات تحرّك الأرقام فعلاً.'),
  h(2, 'لماذا يهم ذلك'),
  p('في أسواق الدفع عند الاستلام، الطلب وعدٌ وليس إيراداً. بين النقرة والنقد مكالمة تأكيد ومندوب توصيل وعميل يستطيع الرفض عند الباب.'),
  h(2, 'خطة عملية'),
  ol('اتصل بكل طلب خلال 30 دقيقة.', 'أكّد العنوان بمعلم قريب.', 'أرسل تذكيراً عبر واتساب قبل يوم التوصيل.'),
  faq({ q: 'ما نسبة التوصيل الجيدة؟', a: 'أكثر من 65% تعتبر صحية في معظم أسواق الخليج.' }),
);

// Covers rendered by `node blog/scripts/demo-covers.mjs` (run it first).
const COVERS = ['cod-delivery-rate', 'pricing-saudi', 'arabic-ad-creatives', 'confirmation-call', 'winning-products', 'landing-pages', 'return-rates', 'upsells'];

const POSTS = [
  { cat: 'cod-operations', featured: true, en: ['How to raise your COD delivery rate to 75%', 'The confirmation, address and re-delivery habits that turn COD orders into cash — with the weekly numbers to track.'], ar: ['كيف ترفع نسبة التوصيل في الدفع عند الاستلام إلى 75%', 'عادات التأكيد والعناوين وإعادة التوصيل التي تحوّل الطلبات إلى نقد.'] },
  { cat: 'dropshipping', featured: true, en: ['Pricing dropshipping products for the Saudi market', 'How to set a price that survives ad costs, delivery fees and returns — with a worked example.'], ar: ['تسعير منتجات الدروبشيبينغ للسوق السعودي', 'كيف تحدد سعراً يتحمل تكلفة الإعلانات والتوصيل والمرتجعات.'] },
  { cat: 'marketing', featured: true, en: ['Arabic ad creatives that convert: 9 patterns', 'Hooks, formats and offers that consistently win in Arabic-speaking audiences.'], ar: null },
  { cat: 'cod-operations', en: ['Writing a confirmation-call script that customers trust', 'Ninety seconds, three facts, zero pressure — the call structure top call centres use.'], ar: ['كتابة نص مكالمة تأكيد يثق به العملاء', 'تسعون ثانية وثلاث معلومات بلا ضغط.'] },
  { cat: 'dropshipping', en: ['Finding winning products without guessing', 'A repeatable shortlist process using demand signals you can check in an afternoon.'], ar: null },
  { cat: 'marketing', en: ['Landing pages for COD: what to put above the fold', 'Price, delivery promise and one clear button — everything else is below.'], ar: ['صفحات الهبوط للدفع عند الاستلام: ماذا تضع في الأعلى', 'السعر ووعد التوصيل وزر واحد واضح.'] },
  { cat: 'cod-operations', en: ['Cutting return rates with better packaging and inserts', 'Small changes at the warehouse that customers notice at the door.'], ar: null },
  { cat: 'dropshipping', en: ['Upsells and cross-sells that lift order value', 'How to add 20–30% to average order value without hurting confirmation rates.'], ar: ['البيع الإضافي والمتقاطع لرفع قيمة الطلب', 'كيف تضيف 20–30% إلى متوسط قيمة الطلب.'] },
];

let made = 0;
for (const [i, post] of POSTS.entries()) {
  const translations = [
    { locale: 'en', slug: post.en[0], title: post.en[0], excerpt: post.en[1], metaDescription: post.en[1].slice(0, 160), contentJson: longBody(post.en[0].toLowerCase()) },
  ];
  if (post.ar) translations.push({ locale: 'ar', slug: post.ar[0], title: post.ar[0], excerpt: post.ar[1], contentJson: arBody });
  const saved = await gql(`mutation($i: BlogPostSaveInput!){ saveBlogPost(input:$i){ id version } }`, {
    i: {
      categoryId: catIds[post.cat],
      featured: !!post.featured,
      coverUrl: `/uploads/blog/demo-${COVERS[i]}.webp`,
      coverWidth: 1600,
      coverHeight: 900,
      translations: translations.map((t) => ({ ...t, coverAlt: t.title })),
      idempotencyKey: `demo-seed-${i}-0001`,
    },
  });
  // Back-date so the feed has a realistic spread.
  const when = new Date(Date.now() - (i + 1) * 2.3 * 86400_000).toISOString();
  await gql(`mutation($i: BlogPostStatusInput!){ setBlogPostStatus(input:$i){ id } }`, {
    i: { id: saved.saveBlogPost.id, version: saved.saveBlogPost.version, status: 'published', publishedAt: when },
  }).catch(() => undefined); // already published on a re-run
  made++;
}
console.log(`seeded ${CATS.length} categories, ${made} posts`);
await seedDemoAds();
