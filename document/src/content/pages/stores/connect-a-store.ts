import type { DocPage } from "../../types";

const W = 1785;
const H = 1254;

const page: DocPage = {
  slug: "stores/connect-a-store",
  title: { en: "Connecting a store", ar: "ربط متجر" },
  summary: {
    en: "Three steps: pick a platform, pick what it can sell, then wire it up. Orders start arriving on their own once it's saved.",
    ar: "ثلاث خطوات: اختر منصة، واختر ما يمكنها بيعه، ثم اربطها. تبدأ الطلبات بالوصول تلقائيًا بمجرد الحفظ.",
  },
  source: [
    "frontend/src/app/(dash)/integrations/page.tsx",
    "frontend/src/components/integrations/IntegrationWizard.tsx",
    "frontend/src/components/integrations/ProductScopePicker.tsx",
  ],
  blocks: [
    {
      kind: "split",
      shot: {
        src: "stores/integrations.png",
        width: W,
        height: H,
        alt: { en: "The Integrations table, listing connected stores with platform, market and status columns.", ar: "جدول الربط، ويعرض المتاجر المربوطة مع أعمدة المنصة والسوق والحالة." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Every store you've connected: its platform, market, connection state, products linked, and orders received so far. **Add integration** starts the wizard below.",
            ar: "كل متجر ربطته: منصته وسوقه وحالة الاتصال وعدد المنتجات المرتبطة والطلبات المستلمة حتى الآن. **إضافة ربط** يبدأ المعالج أدناه.",
          },
        },
      ],
    },

    /* ── Step 1 ─────────────────────────────────────────────────────────── */
    { kind: "h", level: 2, id: "step-1", text: { en: "Step 1 — Platform", ar: "الخطوة ١ — المنصة" } },
    {
      kind: "split",
      shot: {
        src: "stores/integration-create.png",
        width: W,
        height: H,
        alt: { en: "Step one of the connect-a-store wizard: four platform cards.", ar: "الخطوة الأولى من معالج ربط متجر: أربع بطاقات منصات." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Pick one of four cards. ==Locked once saved== — connecting a different platform means creating a new connection, not editing this one.",
            ar: "اختر إحدى البطاقات الأربع. ==تُقفل بعد الحفظ== — ربط منصة مختلفة يعني إنشاء اتصال جديد، لا تعديل هذا.",
          },
        },
        {
          kind: "fields",
          rows: [
            { name: { en: "Shopify", ar: "Shopify" }, desc: { en: "A Shopify store — orders push in through a webhook Shopify calls automatically.", ar: "متجر Shopify — تصل الطلبات عبر webhook يستدعيه Shopify تلقائيًا." } },
            { name: { en: "EasyOrder", ar: "EasyOrder" }, desc: { en: "Same idea, for an EasyOrder storefront.", ar: "نفس الفكرة، لمتجر EasyOrder." } },
            { name: { en: "Custom", ar: "مخصص" }, desc: { en: "A generic webhook URL for any system that can send one — your own site, a form tool, anything.", ar: "رابط webhook عام لأي نظام يستطيع الإرسال — موقعك الخاص، أداة نماذج، أي شيء." } },
            { name: { en: "Google Sheet", ar: "Google Sheet" }, desc: { en: "No push — the platform reads a spreadsheet you keep updated instead.", ar: "لا إرسال — تقرأ المنصة جدول بيانات تحدّثه أنت بدلًا من ذلك." } },
          ],
        },
      ],
    },

    /* ── Step 2 ─────────────────────────────────────────────────────────── */
    { kind: "h", level: 2, id: "step-2", text: { en: "Step 2 — Products", ar: "الخطوة ٢ — المنتجات" } },
    {
      kind: "split",
      side: "end",
      shot: {
        src: "stores/wizard-2-products.png",
        width: W,
        height: H,
        alt: { en: "Step two of the connect-a-store wizard: country and product-scope fields.", ar: "الخطوة الثانية من معالج ربط متجر: حقلا الدولة ونطاق المنتجات." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "==Country== decides the market this connection sells in — also locked once saved. Then a market toggle and a product picker decide what it's allowed to sell.",
            ar: "==الدولة== تحدد السوق الذي يبيع فيه هذا الاتصال — تُقفل أيضًا بعد الحفظ. ثم يحدد مفتاح السوق ومحدد المنتجات ما يُسمح له ببيعه.",
          },
        },
        {
          kind: "fields",
          rows: [
            {
              name: { en: "Drop-shipping", ar: "الدروب شيبنج" },
              desc: { en: "Pick specific SKUs from the platform's own stock for that country.", ar: "اختر أصنافًا محددة من مخزون المنصة لتلك الدولة." },
            },
            {
              name: { en: "Services", ar: "الخدمات" },
              desc: { en: "Your own products instead of the platform's catalogue.", ar: "منتجاتك الخاصة بدل كتالوج المنصة." },
            },
          ],
        },
      ],
    },
    {
      kind: "note",
      tone: "warn",
      text: {
        en: "!!An order naming a SKU you didn't pick here is ignored!! — not queued, not flagged, just dropped.",
        ar: "!!أي طلب يذكر صنفًا لم تختره هنا يُتجاهل!! — لا يُصفّ ولا يُعلَّم، بل يُهمَل ببساطة.",
      },
    },

    /* ── Step 3 ─────────────────────────────────────────────────────────── */
    { kind: "h", level: 2, id: "step-3", text: { en: "Step 3 — Setup", ar: "الخطوة ٣ — الإعداد" } },
    {
      kind: "p",
      text: {
        en: "==Profile Fees== is required on every platform — it decides which price list new orders are billed under. For a drop-shipping connection it's fixed to that country's bundle; for Services, you choose.",
        ar: "==ملف الرسوم== مطلوب في كل منصة — يحدد قائمة الأسعار التي تُحاسب بها الطلبات الجديدة. في الدروب شيبنج يكون ثابتًا على حزمة تلك الدولة؛ وفي الخدمات، تختاره أنت.",
      },
    },
    {
      kind: "h",
      level: 3,
      id: "step-3-sheet",
      text: { en: "Google Sheet setup", ar: "إعداد Google Sheet" },
    },
    {
      kind: "split",
      shot: {
        src: "stores/wizard-3-sheet.png",
        width: W,
        height: H,
        alt: { en: "The Google Sheet setup fields: sheet link, tab name, Google account and Profile Fees.", ar: "حقول إعداد Google Sheet: رابط الجدول واسم التبويب وحساب Google وملف الرسوم." },
      },
      body: [
        {
          kind: "fields",
          rows: [
            { name: { en: "Sheet link", ar: "رابط الجدول" }, required: true, desc: { en: "The spreadsheet's URL.", ar: "رابط جدول البيانات." } },
            { name: { en: "Tab name", ar: "اسم التبويب" }, desc: { en: "Which tab to read. Defaults to \"Sheet1\".", ar: "أي تبويب تُقرأ. الافتراضي \"Sheet1\"." } },
            { name: { en: "Google account", ar: "حساب Google" }, required: true, desc: { en: "Connect the account that can open the sheet — the platform reads through it, not a public link.", ar: "اربط الحساب القادر على فتح الجدول — تقرأ المنصة عبره، لا عبر رابط عام." } },
          ],
        },
        {
          kind: "note",
          tone: "info",
          text: {
            en: "**Test connection** opens the tab for real and, if it can, fills the column mapping below from the actual headers.",
            ar: "**اختبار الاتصال** يفتح التبويب فعليًا، وإن نجح، يملأ ربط الأعمدة أدناه من العناوين الحقيقية.",
          },
        },
      ],
    },
    {
      kind: "h",
      level: 3,
      id: "step-3-webhook",
      text: { en: "Shopify, EasyOrder & Custom setup", ar: "إعداد Shopify وEasyOrder والمخصص" },
    },
    {
      kind: "split",
      side: "end",
      shot: {
        src: "stores/wizard-3-webhook.png",
        width: W,
        height: H,
        alt: { en: "The webhook platform setup fields: webhook URL, store name, store URL and Profile Fees.", ar: "حقول إعداد منصة الـ webhook: رابط الـ webhook واسم المتجر ورابطه وملف الرسوم." },
      },
      body: [
        {
          kind: "fields",
          rows: [
            { name: { en: "Webhook URL", ar: "رابط الـ Webhook" }, desc: { en: "**Generate** issues it. !!Shown once!! — paste it into your store now, it can't be displayed again.", ar: "**توليد** يصدره. !!يظهر مرة واحدة!! — الصقه في متجرك الآن، لن يظهر مجددًا." } },
            { name: { en: "Store name", ar: "اسم المتجر" }, required: true, desc: { en: "For your own reference in the table.", ar: "لمرجعيتك في الجدول فقط." } },
            { name: { en: "Store URL", ar: "رابط المتجر" }, desc: { en: "Optional — where the store actually lives.", ar: "اختياري — أين يقع المتجر فعليًا." } },
          ],
        },
        {
          kind: "note",
          tone: "warn",
          text: {
            en: "!!Leaked webhook URL?!! Regenerate it from the table — the old one stops working the moment you do.",
            ar: "!!تسرّب رابط الـ webhook؟!! أعد توليده من الجدول — يتوقف القديم عن العمل فور ذلك.",
          },
        },
        {
          kind: "p",
          text: {
            en: "Custom and Google Sheet both need a ==column mapping== — matching the fields your source sends (name, phone, product…) to the order fields they become.",
            ar: "يحتاج كل من المخصص وGoogle Sheet إلى ==ربط أعمدة== — مطابقة الحقول التي يرسلها مصدرك (الاسم، الهاتف، المنتج…) بحقول الطلب التي تصبحها.",
          },
        },
      ],
    },

    {
      kind: "note",
      tone: "info",
      text: {
        en: "Once saved, use **Fetch** (Sheets only) to pull rows on demand, **Test** to recheck the connection, and **Logs** to see what actually came through.",
        ar: "بعد الحفظ، استخدم **جلب** (خاص بـ Sheets فقط) لسحب صفوف عند الطلب، و**اختبار** لإعادة فحص الاتصال، و**السجلات** لرؤية ما ورد فعليًا.",
      },
    },
  ],
};

export default page;
