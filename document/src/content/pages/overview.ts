import type { DocPage } from "../types";

const page: DocPage = {
  slug: "",
  title: {
    en: "What this platform is",
    ar: "ما هي هذه المنصة",
  },
  summary: {
    en: "YallahSell is a cash-on-delivery selling platform. Pick products from a shared catalogue, sell them in your market, and the platform confirms, ships, collects and settles. This documentation covers every screen you can open.",
    ar: "يلا سيل منصة بيع بنظام الدفع عند الاستلام. تختار منتجات من كتالوج مشترك، وتبيعها في سوقك، والمنصة تتولى التأكيد والشحن والتحصيل والتسوية. يغطي هذا الدليل كل شاشة يمكنك فتحها.",
  },
  source: [
    "frontend/src/lib/nav.ts (MERCHANT_SECTIONS)",
    "frontend/src/app/(dash)/**",
    "products-frontend/src/app/**",
  ],
  blocks: [
    { kind: "h", level: 2, id: "model", text: { en: "The business model", ar: "نموذج العمل" } },
    {
      kind: "p",
      text: {
        en: "The buyer pays the courier at the door, not you, not in advance. So an order isn't money until it's delivered, and a return costs real money even though nothing was ever paid.",
        ar: "المشتري يدفع لمندوب التوصيل عند الباب، لا لك، ولا مقدمًا. فالطلب ليس مالًا حتى يُسلَّم، والإرجاع يكلّف مالًا حقيقيًا رغم أن أحدًا لم يدفع شيئًا.",
      },
    },
    {
      kind: "flow",
      items: [
        {
          label: { en: "Pick a product", ar: "اختر منتجًا" },
          desc: {
            en: "From the marketplace, or add your own.",
            ar: "من السوق، أو أضف منتجك الخاص.",
          },
        },
        {
          label: { en: "Get an order", ar: "استقبل طلبًا" },
          desc: {
            en: "From your store, a landing page, or entered by hand.",
            ar: "من متجرك أو صفحة هبوط أو بالإدخال اليدوي.",
          },
        },
        {
          label: { en: "Confirmation", ar: "التأكيد" },
          desc: {
            en: "An agent calls the buyer and confirms the order.",
            ar: "يتصل الموظف بالمشتري ويؤكد الطلب.",
          },
        },
        {
          label: { en: "Shipping", ar: "الشحن" },
          desc: {
            en: "Stock is committed and a courier collects it.",
            ar: "يُحجز المخزون ويستلمه مندوب الشحن.",
          },
        },
        {
          label: { en: "Delivery", ar: "التسليم" },
          desc: {
            en: "The buyer pays at the door. Or the parcel comes back.",
            ar: "يدفع المشتري عند الباب. أو يعود الطرد.",
          },
        },
        {
          label: { en: "Settlement", ar: "التسوية" },
          desc: {
            en: "Your share lands in your wallet, fees deducted.",
            ar: "تصل حصتك إلى محفظتك بعد خصم الرسوم.",
          },
        },
      ],
    },

    { kind: "h", level: 2, id: "two-apps", text: { en: "Two places you work", ar: "مكانان تعمل فيهما" } },
    {
      kind: "p",
      text: {
        en: "Two web apps, one login, one feel. Different jobs though.",
        ar: "تطبيقان، تسجيل دخول واحد، شكل واحد. لكن وظيفتان مختلفتان.",
      },
    },
    {
      kind: "table",
      head: [
        { en: "Where", ar: "أين" },
        { en: "What it is for", ar: "لماذا" },
      ],
      rows: [
        [
          { en: "**The dashboard**", ar: "**لوحة التحكم**" },
          {
            en: "Your workspace — orders, products, money, stores.",
            ar: "مساحتك — الطلبات والمنتجات والمال والمتاجر.",
          },
        ],
        [
          { en: "**The marketplace**", ar: "**السوق**" },
          {
            en: "The catalogue of products you can sell, with price, stock and delivery time per country. Reach it from the ==Marketplace== button on Products.",
            ar: "كتالوج المنتجات التي يمكنك بيعها، مع السعر والمخزون ومدة التوصيل لكل دولة. تصل إليه من زر ==السوق== في صفحة المنتجات.",
          },
        ],
      ],
    },
    {
      kind: "note",
      tone: "info",
      title: { en: "Links open beside you", ar: "الروابط تفتح بجانبك" },
      text: {
        en: "Every link in this documentation that points at the platform opens in a ==new tab==, on purpose. Keep the page open on one side and the real screen on the other, and follow along.",
        ar: "كل رابط في هذا الدليل يشير إلى المنصة يفتح في ==تبويب جديد== عن قصد. أبقِ الصفحة مفتوحة على جانب والشاشة الحقيقية على الجانب الآخر، وتابع خطوة بخطوة.",
      },
    },

    {
      kind: "h",
      level: 2,
      id: "services",
      text: { en: "The three services", ar: "الخدمات الثلاث" },
    },
    {
      kind: "p",
      text: {
        en: "Three shapes of the same pipeline. One account can run all three at once.",
        ar: "ثلاثة أشكال لنفس المسار. يمكن لحساب واحد تشغيلها جميعًا معًا.",
      },
    },
    {
      kind: "fields",
      rows: [
        {
          name: { en: "Dropshipping", ar: "الدروب شيبنج" },
          desc: {
            en: "Sell products the platform already stocks. No buying, holding or shipping — your margin is buyer price minus supply price and fees.",
            ar: "تبيع منتجات متوفرة لدى المنصة أصلًا. لا شراء ولا تخزين ولا شحن — ربحك هو سعر المشتري ناقص سعر التوريد والرسوم.",
          },
        },
        {
          name: { en: "YallahShip", ar: "يلا شيب" },
          desc: {
            en: "Your own goods, our warehouse and couriers. You send the stock in; the platform stores, picks, ships and collects.",
            ar: "بضاعتك الخاصة، ومستودعنا ومندوبونا. ترسل المخزون، وتتولى المنصة التخزين والتجهيز والشحن والتحصيل.",
          },
        },
        {
          name: { en: "YallahCare", ar: "يلا كير" },
          desc: {
            en: "Just the call centre — confirmation calls and follow-ups on orders you already have.",
            ar: "مركز الاتصال فقط — مكالمات التأكيد والمتابعة للطلبات الموجودة لديك.",
          },
        },
      ],
    },

    {
      kind: "h",
      level: 2,
      id: "how-to-read",
      text: { en: "How this documentation is organised", ar: "كيف نُظّم هذا الدليل" },
    },
    {
      kind: "p",
      text: {
        en: "The sidebar follows the order you actually meet things in. Each page shows the ==real screen== and what every field on it does.",
        ar: "يتبع الشريط الجانبي الترتيب الذي تقابل به الأشياء فعليًا. كل صفحة تعرض ==الشاشة الحقيقية== وتشرح وظيفة كل حقل فيها.",
      },
    },
    {
      kind: "list",
      items: [
        {
          en: "**Getting started** — creating an account, signing in, and a tour of the dashboard shell.",
          ar: "**البداية** — إنشاء حساب وتسجيل الدخول وجولة في واجهة لوحة التحكم.",
        },
        {
          en: "**Products** — the marketplace, your product list, and the form that adds one.",
          ar: "**المنتجات** — السوق، وقائمة منتجاتك، والنموذج الذي يضيف منتجًا.",
        },
        {
          en: "**Orders** — the table, the five views, the status pipeline, and the three ways an order gets in.",
          ar: "**الطلبات** — الجدول، والعروض الخمسة، ومسار الحالات، والطرق الثلاث لدخول الطلب.",
        },
        {
          en: "**Reports** — what your numbers mean and where each one comes from.",
          ar: "**التقارير** — ماذا تعني أرقامك ومن أين يأتي كل رقم.",
        },
        {
          en: "**Stores** — connecting a shop and building a landing page.",
          ar: "**المتاجر** — ربط متجر وبناء صفحة هبوط.",
        },
        {
          en: "**Money** — the wallet, invoices, and the bank accounts you get paid into.",
          ar: "**المالية** — المحفظة والفواتير والحسابات البنكية التي تستلم عليها.",
        },
      ],
    },
    {
      kind: "note",
      tone: "warn",
      title: { en: "Colour means something here", ar: "اللون هنا له معنى" },
      text: {
        en: "==Blue== marks the thing that matters most in a sentence. !!Amber!! marks a trap or a one-way door. ++Green++ marks the outcome you want. ~~Red~~ marks the failure mode. Nothing is coloured for decoration.",
        ar: "==الأزرق== يشير إلى أهم ما في الجملة. !!الكهرماني!! يشير إلى فخ أو خطوة لا رجعة فيها. ++الأخضر++ يشير إلى النتيجة المطلوبة. ~~الأحمر~~ يشير إلى حالة الفشل. لا يوجد لون للزينة.",
      },
    },
  ],
};

export default page;
