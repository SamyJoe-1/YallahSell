import type { DocPage } from "../../types";

const page: DocPage = {
  slug: "agency/overview",
  title: { en: "Agency", ar: "الوكالة" },
  summary: {
    en: "An agency brings merchants to the platform and follows all of them from one dashboard: it sees their data, manages their accounts, and can pay their fees.",
    ar: "الوكالة تجلب التجار إلى المنصة وتتابعهم جميعًا من لوحة واحدة: ترى بياناتهم، وتدير حساباتهم، ويمكنها دفع رسومهم.",
  },
  source: [
    "frontend/src/lib/nav.ts",
    "docs/agency/AGENCY-MASTER-SPEC.md",
    "docs/agency-guide/AGENCY-GUIDE.md",
  ],
  blocks: [
    { kind: "h", level: 2, id: "big-picture", text: { en: "The big picture", ar: "الصورة العامة" } },
    {
      kind: "p",
      text: {
        en: "An agency is a **merchant that can also watch over its merchants**. It keeps everything a merchant has, and on top of that it sees the data of every merchant it manages.",
        ar: "الوكالة هي **تاجر يستطيع أيضًا متابعة تجاره**. تحتفظ بكل ما لدى التاجر، وفوق ذلك ترى بيانات كل تاجر تديره.",
      },
    },
    {
      kind: "table",
      head: [
        { en: "Account", ar: "الحساب" },
        { en: "Sees", ar: "يرى" },
        { en: "Acts on", ar: "يتصرف في" },
      ],
      rows: [
        [
          { en: "Merchant", ar: "التاجر" },
          { en: "Its own products, orders, wallet and reports.", ar: "منتجاته وطلباته ومحفظته وتقاريره فقط." },
          { en: "Its own data.", ar: "بياناته فقط." },
        ],
        [
          { en: "Agency", ar: "الوكالة" },
          { en: "Its own data ==and== the data of every merchant it manages.", ar: "بياناتها ==و==بيانات كل تاجر تديره." },
          { en: "Its own data, plus a limited set of management actions on its merchants.", ar: "بياناتها، مع مجموعة محدودة من إجراءات الإدارة على تجارها." },
        ],
      ],
    },
    {
      kind: "note",
      tone: "info",
      title: { en: "Activated by our team only", ar: "التفعيل من فريقنا فقط" },
      text: {
        en: "There is no self-service sign-up for agencies. Register a normal account, then contact our team to turn it into an agency.",
        ar: "لا يوجد تسجيل ذاتي للوكالات. سجّل حسابًا عاديًا، ثم تواصل مع فريقنا لتحويله إلى وكالة.",
      },
    },

    { kind: "h", level: 2, id: "becoming", text: { en: "Becoming an agency", ar: "كيف تصبح وكالة" } },
    {
      kind: "steps",
      items: [
        {
          title: { en: "Register a normal account", ar: "سجّل حسابًا عاديًا" },
          body: { en: "You get a merchant account with a referral code.", ar: "تحصل على حساب تاجر مع كود إحالة." },
        },
        {
          title: { en: "Request agency access", ar: "اطلب صلاحية الوكالة" },
          body: { en: "Contact our team.", ar: "تواصل مع فريقنا." },
        },
        {
          title: { en: "Activation", ar: "التفعيل" },
          body: { en: "Our team turns the account into an agency. The agency dashboard appears on your next sign-in.", ar: "يحوّل فريقنا الحساب إلى وكالة. تظهر لوحة الوكالة عند دخولك التالي." },
        },
        {
          title: { en: "Setup", ar: "الإعداد" },
          body: { en: "We set your logo, contact phone, billing mode, fee and margin profiles, and subscription.", ar: "نضبط شعارك، ورقم التواصل، ونمط الفوترة، وملفات الرسوم والهوامش، والاشتراك." },
        },
      ],
    },

    { kind: "h", level: 2, id: "merchants", text: { en: "Bringing merchants in", ar: "ضم التجار" } },
    {
      kind: "table",
      head: [
        { en: "Method", ar: "الطريقة" },
        { en: "How", ar: "كيف" },
      ],
      rows: [
        [
          { en: "Agency link", ar: "رابط الوكالة" },
          { en: "The merchant registers through `/register/<agency-code>` and joins you automatically.", ar: "يسجل التاجر عبر `/register/<agency-code>` وينضم إليك تلقائيًا." },
        ],
        [
          { en: "Created by you", ar: "إنشاء من طرفك" },
          { en: "**Merchants → Add merchant**.", ar: "**التجار ← إضافة تاجر**." },
        ],
        [
          { en: "Attached by our team", ar: "إلحاق من فريقنا" },
          { en: "We move an existing merchant under your agency.", ar: "ننقل تاجرًا موجودًا تحت وكالتك." },
        ],
      ],
    },
    {
      kind: "note",
      tone: "warn",
      title: { en: "One agency per merchant", ar: "وكالة واحدة لكل تاجر" },
      text: {
        en: "A merchant belongs to !!one agency at a time!!. An agency can manage up to **2,000** merchants.",
        ar: "ينتمي التاجر إلى !!وكالة واحدة فقط في الوقت نفسه!!. يمكن للوكالة إدارة حتى **2,000** تاجر.",
      },
    },

    { kind: "h", level: 2, id: "sees", text: { en: "What you can see", ar: "ماذا ترى" } },
    {
      kind: "p",
      text: {
        en: "Every page is limited to ++you and your own merchants++. Other merchants never appear — not in lists, filters, search, exports or direct links. A **Merchant** filter is on every page that mixes several merchants.",
        ar: "كل صفحة مقصورة على ++وكالتك وتجارك فقط++. لا يظهر أي تاجر آخر — لا في القوائم ولا الفلاتر ولا البحث ولا التصدير ولا الروابط المباشرة. يوجد فلتر **التاجر** في كل صفحة تجمع عدة تجار.",
      },
    },
    {
      kind: "table",
      head: [
        { en: "Area", ar: "القسم" },
        { en: "Pages", ar: "الصفحات" },
      ],
      rows: [
        [{ en: "Analytics", ar: "التحليلات" }, { en: "Reports, Stock management, Insights, Operation performance", ar: "التقارير، إدارة المخزون، الرؤى، أداء العمليات" }],
        [{ en: "Merchants", ar: "التجار" }, { en: "The list of your merchants", ar: "قائمة تجارك" }],
        [{ en: "Products", ar: "المنتجات" }, { en: "Your merchants' products + the drop-shipping catalogue", ar: "منتجات تجارك + كتالوج الدروب شيبينج" }],
        [{ en: "Orders", ar: "الطلبات" }, { en: "Drop shipping, Call center, Logistic, Full operation", ar: "الدروب شيبينج، الكول سنتر، اللوجستيات، التشغيل الكامل" }],
        [{ en: "Finance", ar: "المالية" }, { en: "Wallets, Transactions, Bank accounts, Profile fees, Margin profiles, Subscription", ar: "المحافظ، المعاملات، الحسابات البنكية، ملفات الرسوم، ملفات الهوامش، الاشتراك" }],
        [{ en: "Stores", ar: "المتاجر" }, { en: "Integrations, All stores", ar: "التكاملات، كل المتاجر" }],
        [{ en: "My account", ar: "حسابي" }, { en: "Account, Wallet, Invoices, Bank accounts", ar: "الحساب، المحفظة، الفواتير، الحسابات البنكية" }],
      ],
    },

    { kind: "h", level: 2, id: "does", text: { en: "What you can do", ar: "ماذا يمكنك أن تفعل" } },
    {
      kind: "p",
      text: {
        en: "You have the ==same action rights as a merchant==. You **manage** your merchants; you do not **operate** their orders.",
        ar: "لديك ==نفس صلاحيات التاجر==. أنت **تدير** تجارك؛ ولا **تشغّل** طلباتهم.",
      },
    },
    {
      kind: "table",
      head: [
        { en: "Allowed", ar: "مسموح" },
        { en: "Not allowed", ar: "غير مسموح" },
      ],
      rows: [
        [{ en: "Create, edit, disable or activate a merchant", ar: "إنشاء تاجر أو تعديله أو تعطيله أو تفعيله" }, { en: "Create, import or edit a merchant's orders", ar: "إنشاء طلبات التاجر أو استيرادها أو تعديلها" }],
        [{ en: "View a merchant's reports and wallet", ar: "عرض تقارير التاجر ومحفظته" }, { en: "Change order status, reset, refund, set as paid", ar: "تغيير حالة الطلب، إعادة الضبط، الاسترداد، التعيين كمدفوع" }],
        [{ en: "View, track and export orders", ar: "عرض الطلبات وتتبعها وتصديرها" }, { en: "Set or change a merchant's password", ar: "تعيين كلمة مرور التاجر أو تغييرها" }],
        [{ en: "Add and edit a merchant's bank account", ar: "إضافة حساب بنكي للتاجر وتعديله" }, { en: "Delete a bank account or change the primary one", ar: "حذف حساب بنكي أو تغيير الحساب الأساسي" }],
        [{ en: "Connect stores for a merchant", ar: "ربط متاجر للتاجر" }, { en: "Withdraw from a merchant's wallet", ar: "السحب من محفظة التاجر" }],
        [{ en: "Run your own products, orders and stores", ar: "إدارة منتجاتك وطلباتك ومتاجرك" }, { en: "Create or edit fee and margin profiles", ar: "إنشاء ملفات الرسوم والهوامش أو تعديلها" }],
      ],
    },
    {
      kind: "note",
      tone: "info",
      title: { en: "Passwords", ar: "كلمات المرور" },
      text: {
        en: "You set a password only once, when you create the merchant. After that the merchant uses **Forgot password**. Every change you make to a merchant's account is logged and the merchant is notified.",
        ar: "تعيّن كلمة المرور مرة واحدة فقط، عند إنشاء التاجر. بعد ذلك يستخدم التاجر **نسيت كلمة المرور**. كل تغيير تجريه على حساب التاجر يُسجَّل ويُبلَّغ به التاجر.",
      },
    },

    { kind: "h", level: 2, id: "pricing", text: { en: "Fees and pricing", ar: "الرسوم والتسعير" } },
    {
      kind: "fields",
      rows: [
        {
          name: { en: "Agency fee profile", ar: "ملف رسوم الوكالة" },
          desc: {
            en: "Service fees per country and service. Replaces the public fees for your merchants. View it in **Finance → Profile fees**.",
            ar: "رسوم الخدمات لكل دولة وخدمة. تحل محل الرسوم العامة لتجارك. اعرضها في **المالية ← ملفات الرسوم**.",
          },
        },
        {
          name: { en: "Agency margin profile", ar: "ملف هوامش الوكالة" },
          desc: {
            en: "Selling-price margins per country, for merchants without a private margin. View it in **Finance → Margin profiles**.",
            ar: "هوامش سعر البيع لكل دولة، للتجار الذين ليس لديهم هامش خاص. اعرضها في **المالية ← ملفات الهوامش**.",
          },
        },
      ],
    },
    {
      kind: "list",
      items: [
        { en: "Both are set by our team; you view them.", ar: "يضبطهما فريقنا؛ وأنت تعرضهما فقط." },
        { en: "A new profile applies to orders created **after** it is set.", ar: "الملف الجديد يُطبق على الطلبات المنشأة **بعد** ضبطه." },
        { en: "A private profile given to one merchant always wins over the agency profile.", ar: "الملف الخاص الممنوح لتاجر معين له الأولوية دائمًا على ملف الوكالة." },
        { en: "No agency profile for a country or service ⇒ the public one applies.", ar: "لا يوجد ملف وكالة لدولة أو خدمة ⇐ يُطبق الملف العام." },
      ],
    },

    { kind: "h", level: 2, id: "billing", text: { en: "Billing on agency", ar: "الفوترة على الوكالة" } },
    {
      kind: "table",
      head: [
        { en: "Setting", ar: "الإعداد" },
        { en: "Who pays order fees", ar: "من يدفع رسوم الطلبات" },
      ],
      rows: [
        [{ en: "Off (default)", ar: "مغلق (افتراضي)" }, { en: "Each merchant pays its own fees.", ar: "كل تاجر يدفع رسومه بنفسه." }],
        [{ en: "On", ar: "مفعل" }, { en: "==You pay== the fees of your merchants' orders.", ar: "==أنت تدفع== رسوم طلبات تجارك." }],
      ],
    },
    {
      kind: "list",
      items: [
        { en: "When On, the merchant's wallet gets its earnings **without fees**; product cost is still deducted.", ar: "عند التفعيل، تستلم محفظة التاجر أرباحه **بدون رسوم**؛ وتظل تكلفة المنتج مخصومة." },
        { en: "The same fees go to your wallet, one line per order: *Fees of order #X (merchant #Y)*.", ar: "تذهب الرسوم نفسها إلى محفظتك، سطر لكل طلب: *رسوم الطلب #X (التاجر #Y)*." },
        { en: "**Covered:** call-center, logistic, up-sell / cross-sell, drop-shipping delivery and call-center legs, return (RTO) fees.", ar: "**مشمول:** رسوم الكول سنتر، اللوجستيات، البيع الإضافي والمتقاطع، رسوم توصيل وكول سنتر الدروب شيبينج، رسوم المرتجع (RTO)." },
        { en: "**Not covered:** product cost, store fees, affiliate commission.", ar: "**غير مشمول:** تكلفة المنتج، رسوم المتجر، عمولة الإحالة." },
      ],
    },
    {
      kind: "note",
      tone: "warn",
      title: { en: "New orders only", ar: "الطلبات الجديدة فقط" },
      text: {
        en: "The payer is recorded on each order when it is created. Switching the setting !!never moves fees of existing orders!!. A reset order reverses your charge; a refunded order keeps it.",
        ar: "يُسجَّل الدافع على كل طلب عند إنشائه. تغيير الإعداد !!لا ينقل أبدًا رسوم الطلبات الموجودة!!. إعادة ضبط الطلب تلغي الرسوم عليك؛ والطلب المسترد يحتفظ بها.",
      },
    },

    { kind: "h", level: 2, id: "wallet", text: { en: "Your wallet", ar: "محفظتك" } },
    {
      kind: "p",
      text: {
        en: "Your wallet is separate from your merchants' wallets. **My account → Wallet** shows your balance, your own earnings and your fee charges. A negative balance is settled through **My account → Invoices**. **Finance → Wallets** and **Transactions** show your merchants' money, view only.",
        ar: "محفظتك منفصلة عن محافظ تجارك. **حسابي ← المحفظة** تعرض رصيدك وأرباحك ورسومك. يُسوى الرصيد السالب من خلال **حسابي ← الفواتير**. **المالية ← المحافظ** و**المعاملات** تعرض أموال تجارك للعرض فقط.",
      },
    },
    { kind: "code", code: "Available = Orders − Fees − Withdrawn − Pending" },

    { kind: "h", level: 2, id: "subscription", text: { en: "Subscription", ar: "الاشتراك" } },
    {
      kind: "flow",
      items: [
        { label: { en: "Due", ar: "مستحق" }, desc: { en: "Pay button appears 7 days before expiry.", ar: "يظهر زر الدفع قبل الانتهاء بـ 7 أيام." } },
        { label: { en: "Submitted", ar: "مُرسل" }, desc: { en: "You press Pay with a note and optional proof.", ar: "تضغط دفع مع ملاحظة وإثبات اختياري." } },
        { label: { en: "Approved", ar: "مقبول" }, desc: { en: "Expiry moves to the end of the next period.", ar: "ينتقل تاريخ الانتهاء إلى نهاية الفترة التالية." } },
        { label: { en: "Rejected", ar: "مرفوض" }, desc: { en: "A note explains why; submit again.", ar: "ملاحظة توضح السبب؛ أرسل مرة أخرى." } },
      ],
    },
    {
      kind: "note",
      tone: "success",
      title: { en: "Expired is a warning, not a block", ar: "الانتهاء تحذير وليس إيقافًا" },
      text: {
        en: "Reminders come at 7 days, 3 days and on the day. An expired subscription shows a banner — ++nothing is blocked++, for you or your merchants.",
        ar: "تصلك تذكيرات قبل 7 أيام و3 أيام وفي اليوم نفسه. الاشتراك المنتهي يظهر شريط تحذير — ++لا يتم إيقاف أي شيء++، لا لك ولا لتجارك.",
      },
    },

    { kind: "h", level: 2, id: "branding", text: { en: "Branding", ar: "الهوية" } },
    {
      kind: "table",
      head: [
        { en: "Page", ar: "الصفحة" },
        { en: "URL", ar: "الرابط" },
      ],
      rows: [
        [{ en: "Register", ar: "التسجيل" }, { en: "`/register/<agency-code>`", ar: "`/register/<agency-code>`" }],
        [{ en: "Sign in", ar: "الدخول" }, { en: "`/login/<agency-code>`", ar: "`/login/<agency-code>`" }],
        [{ en: "Forgot password", ar: "نسيت كلمة المرور" }, { en: "`/forgot-password/<agency-code>`", ar: "`/forgot-password/<agency-code>`" }],
      ],
    },
    {
      kind: "p",
      text: {
        en: "Your logo shows at the top of these forms, and your **contact phone** replaces our support number in your merchants' sidebar. Logo: PNG, JPG or WebP, up to 2 MB, uploaded by our team.",
        ar: "يظهر شعارك أعلى هذه النماذج، ويحل **رقم تواصلك** محل رقم الدعم لدينا في الشريط الجانبي لتجارك. الشعار: PNG أو JPG أو WebP، حتى 2 ميجابايت، ويرفعه فريقنا.",
      },
    },

    { kind: "h", level: 2, id: "faq", text: { en: "FAQ", ar: "أسئلة شائعة" } },
    {
      kind: "fields",
      rows: [
        { name: { en: "Can I place orders for a merchant?", ar: "هل يمكنني إنشاء طلبات لتاجر؟" }, desc: { en: "No. Merchants create their own orders; you follow them.", ar: "لا. التجار ينشئون طلباتهم؛ وأنت تتابعها." } },
        { name: { en: "A merchant forgot its password.", ar: "تاجر نسي كلمة المرور." }, desc: { en: "It uses **Forgot password** on the sign-in page.", ar: "يستخدم **نسيت كلمة المرور** في صفحة الدخول." } },
        { name: { en: "Billing on agency turned on today — are yesterday's fees moved?", ar: "فُعّلت الفوترة على الوكالة اليوم — هل تنتقل رسوم الأمس؟" }, desc: { en: "No. Only orders created after the change.", ar: "لا. فقط الطلبات المنشأة بعد التغيير." } },
        { name: { en: "Can I move a merchant to another agency?", ar: "هل يمكنني نقل تاجر إلى وكالة أخرى؟" }, desc: { en: "No. Contact our team.", ar: "لا. تواصل مع فريقنا." } },
      ],
    },
  ],
};

export default page;
