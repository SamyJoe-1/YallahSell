import type { DocPage } from "../../types";

const W1785 = 1785, H1254 = 1254;
const W2160 = 2160, H1350 = 1350;

const page: DocPage = {
  slug: "stores/landing-pages",
  title: { en: "Landing pages", ar: "صفحات الهبوط" },
  summary: {
    en: "A one-product page you build in five steps and send to review before it goes live.",
    ar: "صفحة منتج واحد تبنيها في خمس خطوات وترسلها للمراجعة قبل نشرها.",
  },
  source: [
    "frontend/src/app/(dash)/landing-pages/page.tsx",
    "frontend/src/components/landing/LandingWizard.tsx",
  ],
  blocks: [
    {
      kind: "split",
      shot: {
        src: "stores/landing-pages.png",
        width: W1785,
        height: H1254,
        alt: { en: "The Landing pages table, showing product, country, type, price and status.", ar: "جدول صفحات الهبوط، ويعرض المنتج والدولة والنوع والسعر والحالة." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Every landing page you've built: which product, which country, its price, and where it stands in review. **Add landing page** starts the builder below.",
            ar: "كل صفحة هبوط بنيتها: أي منتج، وأي دولة، وسعرها، وموضعها في المراجعة. **إضافة صفحة هبوط** يبدأ المنشئ أدناه.",
          },
        },
      ],
    },

    /* ── Step 1 ─────────────────────────────────────────────────────────── */
    { kind: "h", level: 2, id: "step-1", text: { en: "Step 1 — Who it's for", ar: "الخطوة ١ — لمن هي" } },
    {
      kind: "split",
      shot: {
        src: "stores/landing-create.png",
        width: W1785,
        height: H1254,
        alt: { en: "Step one of the landing page builder: choosing Marketplace or My Products.", ar: "الخطوة الأولى من منشئ صفحة الهبوط: اختيار المتجر أو منتجاتي." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Just one required choice: ==Marketplace== (the platform's stock) or ==My Products== (your own). It decides which products step 2 shows you.",
            ar: "اختيار واحد مطلوب فقط: ==المتجر== (مخزون المنصة) أو ==منتجاتي== (مخزونك الخاص). يحدد المنتجات التي تعرضها الخطوة ٢.",
          },
        },
      ],
    },

    /* ── Step 2 ─────────────────────────────────────────────────────────── */
    { kind: "h", level: 2, id: "step-2", text: { en: "Step 2 — Product", ar: "الخطوة ٢ — المنتج" } },
    {
      kind: "split",
      side: "end",
      shot: {
        src: "stores/lp-wizard-2-product.png",
        width: W1785,
        height: H1254,
        alt: { en: "Step two of the landing page builder: a searchable grid of product cards.", ar: "الخطوة الثانية من منشئ صفحة الهبوط: شبكة قابلة للبحث من بطاقات المنتجات." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Search and filter by country, then pick ==one product in one country==. A landing page sells a single item — that's the whole point of the format.",
            ar: "ابحث وفلتر حسب الدولة، ثم اختر ==منتجًا واحدًا في دولة واحدة==. صفحة الهبوط تبيع صنفًا واحدًا فقط — وهذا جوهر هذا الشكل.",
          },
        },
      ],
    },

    /* ── Step 3 ─────────────────────────────────────────────────────────── */
    { kind: "h", level: 2, id: "step-3", text: { en: "Step 3 — Template", ar: "الخطوة ٣ — القالب" } },
    {
      kind: "split",
      shot: {
        src: "stores/lp-wizard-3-template.png",
        width: W1785,
        height: H1254,
        alt: { en: "Step three of the landing page builder: three template choices, Card, Flyer and Editorial.", ar: "الخطوة الثالثة من منشئ صفحة الهبوط: ثلاثة قوالب، بطاقة ومنشور وتحريري." },
      },
      body: [
        {
          kind: "fields",
          rows: [
            { name: { en: "Card", ar: "بطاقة" }, desc: { en: "Compact, product-card layout.", ar: "تخطيط مضغوط على شكل بطاقة منتج." } },
            { name: { en: "Flyer", ar: "منشور" }, desc: { en: "Bigger imagery, poster-like.", ar: "صور أكبر، بشكل ملصق." } },
            { name: { en: "Editorial", ar: "تحريري" }, desc: { en: "Longer, story-driven layout.", ar: "تخطيط أطول يعتمد على السرد." } },
          ],
        },
      ],
    },

    /* ── Step 4 ─────────────────────────────────────────────────────────── */
    { kind: "h", level: 2, id: "step-4", text: { en: "Step 4 — Your offer", ar: "الخطوة ٤ — عرضك" } },
    {
      kind: "split",
      side: "end",
      shot: {
        src: "stores/lp-wizard-4-offer.png",
        width: W1785,
        height: H1254,
        alt: { en: "Step four of the landing page builder: the price table, title, slug, brand and photo fields.", ar: "الخطوة الرابعة من منشئ صفحة الهبوط: جدول السعر وحقول العنوان والرابط والعلامة والصور." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Everything the buyer sees. Price is per SKU (one row per variety, if the product has any).",
            ar: "كل ما يراه المشتري. السعر لكل صنف (صف لكل نوع، إن كان للمنتج أنواع).",
          },
        },
      ],
    },
    {
      kind: "fields",
      rows: [
        { name: { en: "Sell price", ar: "سعر البيع" }, required: true, desc: { en: "==Floored at cost plus margin== — the field flags it red if you go under.", ar: "==لا يقل عن التكلفة زائد الهامش== — يُعلَّم الحقل بالأحمر إذا نزلت عنه." } },
        { name: { en: "Compare-at price", ar: "السعر قبل الخصم" }, desc: { en: "Optional — shown struck through beside the sell price, for a discount look.", ar: "اختياري — يُعرض مشطوبًا بجانب سعر البيع، لإظهار خصم." } },
        { name: { en: "Title", ar: "العنوان" }, required: true, desc: { en: "The page's own headline — doesn't have to match the product's.", ar: "عنوان الصفحة الخاص بها — لا يلزم أن يطابق عنوان المنتج." } },
        { name: { en: "Slug", ar: "الرابط" }, required: true, desc: { en: "The page's URL, `/lp/<slug>`. Lower-case letters, numbers and dashes only — typed characters outside that are stripped as you go.", ar: "رابط الصفحة، `/lp/<slug>`. حروف صغيرة وأرقام وشرطات فقط — أي حرف آخر يُحذف أثناء الكتابة." } },
        { name: { en: "Badge", ar: "الشارة" }, desc: { en: "Optional small label on the page, e.g. \"Limited offer\".", ar: "شارة صغيرة اختيارية على الصفحة، مثل \"عرض محدود\"." } },
        { name: { en: "Brand name", ar: "اسم العلامة" }, required: true, desc: { en: "What the page calls you.", ar: "الاسم الذي تظهر به الصفحة." } },
        { name: { en: "Brand mark", ar: "شعار العلامة" }, desc: { en: "A one- or two-character mark — fills itself from the brand name if left alone.", ar: "شعار من حرف أو حرفين — يُملأ تلقائيًا من اسم العلامة إن تُرك فارغًا." } },
        { name: { en: "Profile Fees", ar: "ملف الرسوم" }, desc: { en: "==My Products only== — which price list this page's orders are billed under.", ar: "==لمنتجاتي فقط== — قائمة الأسعار التي تُحاسب بها طلبات هذه الصفحة." } },
        { name: { en: "Photos", ar: "الصور" }, desc: { en: "Up to 20. The first is the hero image.", ar: "حتى ٢٠ صورة. الأولى هي الصورة الرئيسية." } },
      ],
    },

    /* ── Step 5 ─────────────────────────────────────────────────────────── */
    { kind: "h", level: 2, id: "step-5", text: { en: "Step 5 — Tracking & launch", ar: "الخطوة ٥ — التتبع والنشر" } },
    {
      kind: "split",
      shot: {
        src: "stores/lp-wizard-5-launch.png",
        width: W1785,
        height: H1254,
        alt: { en: "The landing page builder wizard, final step with tracking pixels and a summary.", ar: "معالج بناء صفحة الهبوط، الخطوة الأخيرة مع بكسلات التتبع وملخص." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Add tracking pixels (Meta, TikTok, Google…) if you run ads to this page — optional, add as many as you use. A summary of everything above sits beside ==Send to review==.",
            ar: "أضف بكسلات تتبع (Meta وTikTok وGoogle…) إن كنت تشغّل إعلانات لهذه الصفحة — اختياري، أضف بقدر ما تستخدم. ملخص لكل ما سبق يظهر بجانب ==إرسال للمراجعة==.",
          },
        },
        {
          kind: "note",
          tone: "warn",
          text: {
            en: "~~Not public~~ until it clears review — a rejection tells you why and sends you back to fix it.",
            ar: "~~ليست منشورة~~ حتى تُجتاز المراجعة — والرفض يخبرك بالسبب ويعيدك لإصلاحها.",
          },
        },
      ],
    },
    {
      kind: "shot",
      shot: {
        src: "stores/landing-1.png",
        width: W2160,
        height: H1350,
        alt: { en: "A published landing page as a buyer sees it, with a guest order form.", ar: "صفحة هبوط منشورة كما يراها المشتري، مع نموذج طلب للزائر." },
        caption: { en: "What a buyer sees — no account needed to order.", ar: "ما يراه المشتري — لا حاجة لحساب لتقديم طلب." },
      },
    },
  ],
};

export default page;
