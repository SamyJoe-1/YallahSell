import type { LandingPage, LandingTheme } from "./landing";

/**
 * Demo landing pages — the stand-in for `landingPage(slug)` until the resolver
 * ships. Reached ONLY when `NEXT_PUBLIC_LANDING_FIXTURES=1`; see
 * `fetchLandingPage`.
 *
 * These are not filler. Each one exercises a shape the real data will take, so
 * the page is proven against the range rather than against one happy row:
 *
 *   makeup-bag  card  · Arabic RTL · ONE variety axis · one variety out of stock
 *   volt-pods   card  · English LTR · TWO axes · a dead combination between them
 *   argan-oil   card  · Arabic RTL · NO varieties · reviews on, rail off
 *   flyer-deal  flyer · Arabic RTL · full-bleed poster stack, zero JS above the form
 *   oud-royal   editorial · Arabic RTL · high-ticket, chip axis, one size sold out
 *
 * argan-oil matters most among the `card` set: a product with no varieties at
 * all is the common case in COD, and it is the shape a picker written for
 * variants tends to break on. flyer-deal is a different RENDER TREE
 * (`LandingPage.template`), not a palette swap of the same one — see
 * `LandingTemplate` and `FlyerLanding`.
 */

const money = (amount: string, code = "SAR", symbol = "ر.س") => ({
  amount,
  currencyCode: code,
  currencySymbol: symbol,
});

const THEME_TEAL: LandingTheme = {
  // #00809D from the legacy page fails AA against white text; deepened until
  // it passes, which is what a landing page read outdoors on a phone needs.
  brand: "#00697f",
  brandDeep: "#004e5f",
  brandTint: "#e2f0f4",
  cta: "#e05e00",
  ctaHover: "#f57209",
  brandDark: "#54c4dd",
  brandDeepDark: "#8adcef",
  brandTintDark: "#0f2f38",
  ctaDark: "#f5760d",
  ctaHoverDark: "#ff8d2e",
};

const THEME_INDIGO: LandingTheme = {
  brand: "#4338ca",
  brandDeep: "#312e81",
  brandTint: "#eaeaff",
  cta: "#0f766e",
  ctaHover: "#12897f",
  brandDark: "#a5b4fc",
  brandDeepDark: "#c7d2fe",
  brandTintDark: "#221f4d",
  ctaDark: "#14b8a6",
  ctaHoverDark: "#2dd4bf",
};

const THEME_BRONZE: LandingTheme = {
  brand: "#7a5c2e",
  brandDeep: "#57411f",
  brandTint: "#f6eeda",
  cta: "#a8422a",
  ctaHover: "#c04f33",
  brandDark: "#d8b271",
  brandDeepDark: "#e8ca97",
  brandTintDark: "#33280f",
  ctaDark: "#e2705a",
  ctaHoverDark: "#ee8874",
};

const ALL_ON = {
  rail: true,
  trust: true,
  urgency: true,
  reviews: true,
  details: true,
  stickyBar: true,
  tapToForm: true,
  formFirst: false,
};

const GULF_CODES = ["+966", "+971", "+965", "+973", "+968", "+974"];

/** 24h out, recomputed per call so the demo countdown is never already dead. */
const soon = () => new Date(Date.now() + 23 * 3600e3 + 59 * 60e3).toISOString();

// ── 1 · Arabic RTL · one axis ────────────────────────────────────────────────

const makeupBag = (): LandingPage => ({
  id: "lp_demo_makeup",
  slug: "makeup-bag",
  template: "card",
  locale: "ar",
  merchantName: "متجر لمسة الجمال",
  merchantMark: "ل",
  theme: THEME_TEAL,
  title: "شنطة مكياج متكاملة ٣٦ لون + مرآة",
  badge: "وفّر ٢٨٪",
  images: [
    { url: "/lp-demo/makeup-pink.svg", alt: "شنطة مكياج — وردي", width: 400, height: 400 },
    { url: "/lp-demo/makeup-burgundy.svg", alt: "شنطة مكياج — عنابي", width: 400, height: 400 },
    { url: "/lp-demo/makeup-gold.svg", alt: "شنطة مكياج — ذهبي", width: 400, height: 400 },
    { url: "/lp-demo/makeup-black.svg", alt: "شنطة مكياج — أسود", width: 400, height: 400 },
  ],
  varieties: [
    {
      key: "color",
      label: "اللون",
      kind: "swatch",
      values: [
        { value: "pink", label: "وردي", hex: "#e8a0ae" },
        { value: "burgundy", label: "عنابي", hex: "#8e3b4e" },
        { value: "gold", label: "ذهبي", hex: "#c9a227" },
        { value: "black", label: "أسود", hex: "#2b2b33" },
      ],
    },
  ],
  skus: [
    {
      id: "s1", code: "MKB-PNK", varietyKey: "color:pink",
      selection: [{ key: "color", value: "pink" }],
      price: money("433.50"), compareAtPrice: money("599.00"),
      inStock: true, imageIndex: 0,
    },
    {
      id: "s2", code: "MKB-BRG", varietyKey: "color:burgundy",
      selection: [{ key: "color", value: "burgundy" }],
      price: money("449.00"), compareAtPrice: money("599.00"),
      inStock: true, imageIndex: 1,
    },
    {
      id: "s3", code: "MKB-GLD", varietyKey: "color:gold",
      selection: [{ key: "color", value: "gold" }],
      price: money("469.00"), compareAtPrice: money("639.00"),
      inStock: true, imageIndex: 2,
    },
    {
      id: "s4", code: "MKB-BLK", varietyKey: "color:black",
      selection: [{ key: "color", value: "black" }],
      price: money("433.50"), compareAtPrice: money("599.00"),
      inStock: false, imageIndex: 3,
    },
  ],
  trust: [
    { icon: "truck", title: "شحن مجاني", sub: "لكل المملكة" },
    { icon: "return", title: "إرجاع ١٤ يوم", sub: "بدون أسباب" },
    { icon: "cash", title: "ادفع للمندوب", sub: "عند الاستلام" },
  ],
  payments: [
    { value: "cod", title: "الدفع عند الاستلام", sub: "تدفع نقداً للمندوب", tag: "الأكثر طلباً" },
    { value: "card", title: "بطاقة مدى أو فيزا", sub: "دفع آمن ومشفّر" },
  ],
  cities: [
    "الرياض", "جدة", "مكة المكرمة", "المدينة المنورة", "الدمام", "الخبر", "الظهران",
    "الطائف", "بريدة", "عنيزة", "تبوك", "خميس مشيط", "أبها", "حائل", "نجران",
    "جازان", "ينبع", "الجبيل", "الأحساء", "عرعر", "سكاكا",
  ],
  phoneCodes: GULF_CODES,
  defaultPhoneCode: "+966",
  reviews: null,
  details: [
    {
      icon: "list",
      title: "وصف المنتج",
      html:
        "<p>شنطة مكياج متكاملة تفتح على أربع طبقات دوّارة، تضم ٣٦ لون ظلال، ٦ أحمر خدود، " +
        "٤ أحمر شفاه كريمي، وبودرة تثبيت. مزوّدة بمرآة كبيرة مقاومة للكسر وفرش ناعمة " +
        "مضمّنة داخل الغطاء.</p>" +
        "<p>الخامات خالية من البارابين ومناسبة للبشرة الحساسة، والعلبة من بلاستيك ABS " +
        "مقاوم للسقوط بحجم يناسب حقيبة اليد أو السفر.</p>",
    },
    {
      icon: "bag",
      title: "كيف تستلم طلبك؟",
      html:
        '<ol class="lp-steps"><li>تعبّي الاستمارة أعلاه — الاسم والجوال والمدينة فقط.</li>' +
        "<li>يتصل بك موظفنا خلال ساعات لتأكيد الطلب والعنوان.</li>" +
        "<li>نشحن الطلب ويصلك خلال يومين إلى أربعة أيام عمل.</li>" +
        "<li>تفتح الشحنة، تتأكد منها، ثم تدفع للمندوب نقداً.</li></ol>",
    },
    {
      icon: "star",
      title: "المواصفات",
      html:
        '<dl class="lp-specs"><div><dt>عدد الألوان</dt><dd>٣٦ ظلال + ٦ خدود</dd></div>' +
        "<div><dt>المقاس</dt><dd>١٨ × ١٨ × ٥ سم</dd></div>" +
        "<div><dt>الوزن</dt><dd>٦٤٠ جرام</dd></div>" +
        "<div><dt>الضمان</dt><dd>سنة ضد عيوب الصناعة</dd></div></dl>",
    },
    {
      icon: "help",
      title: "أسئلة شائعة",
      html:
        "<p><b>هل أدفع أي شيء الآن؟</b><br>لا. لا تدفع ريال واحد حتى تستلم الشحنة بيدك وتتأكد منها.</p>" +
        "<p><b>كم يستغرق التوصيل؟</b><br>من يومين إلى أربعة أيام عمل داخل المملكة، والشحن مجاني.</p>" +
        "<p><b>لو ما أعجبني المنتج؟</b><br>ترجعه خلال ١٤ يوم وتسترد المبلغ كاملاً بدون أسئلة.</p>",
    },
  ],
  footerHtml:
    "متجر لمسة الجمال · سجل تجاري ١٠١٠XXXXXX<br>خدمة العملاء ٩ص – ٩م · جميع الحقوق محفوظة ٢٠٢٦",
  offerEndsAt: soon(),
  freeShipping: true,
  flags: ALL_ON,
  copy: null,
  // Empty on purpose: a demo page must not carry a real ad-platform id, and
  // an invented one would fire events at an account nobody owns.
  pixels: [],
  offers: [],
});

// ── 2 · English LTR · two axes, one dead combination ─────────────────────────

const voltPods = (): LandingPage => ({
  id: "lp_demo_volt",
  slug: "volt-pods",
  template: "card",
  locale: "en",
  merchantName: "Volt Audio",
  merchantMark: "V",
  theme: THEME_INDIGO,
  title: "Volt Pods Pro — Active Noise Cancelling",
  badge: "SAVE 33%",
  images: [
    { url: "/lp-demo/buds-indigo.svg", alt: "Volt Pods — Indigo", width: 400, height: 400 },
    { url: "/lp-demo/buds-sand.svg", alt: "Volt Pods — Sand", width: 400, height: 400 },
    { url: "/lp-demo/buds-slate.svg", alt: "Volt Pods — Slate", width: 400, height: 400 },
  ],
  varieties: [
    {
      key: "color",
      label: "Colour",
      kind: "swatch",
      values: [
        { value: "indigo", label: "Indigo", hex: "#4f46e5" },
        { value: "sand", label: "Sand", hex: "#c3a37a" },
        { value: "slate", label: "Slate", hex: "#3f4a56" },
      ],
    },
    {
      key: "model",
      label: "Model",
      kind: "chip",
      values: [
        { value: "pro", label: "Pods Pro" },
        { value: "max", label: "Pods Max" },
      ],
    },
  ],
  skus: [
    {
      id: "v1", code: "VP-IND-PRO", varietyKey: "color:indigo|model:pro",
      selection: [{ key: "color", value: "indigo" }, { key: "model", value: "pro" }],
      price: money("299.00", "AED", "د.إ"), compareAtPrice: money("449.00", "AED", "د.إ"),
      inStock: true, imageIndex: 0,
    },
    {
      id: "v2", code: "VP-IND-MAX", varietyKey: "color:indigo|model:max",
      selection: [{ key: "color", value: "indigo" }, { key: "model", value: "max" }],
      price: money("389.00", "AED", "د.إ"), compareAtPrice: money("549.00", "AED", "د.إ"),
      inStock: true, imageIndex: 0,
    },
    {
      id: "v3", code: "VP-SND-PRO", varietyKey: "color:sand|model:pro",
      selection: [{ key: "color", value: "sand" }, { key: "model", value: "pro" }],
      price: money("299.00", "AED", "د.إ"), compareAtPrice: money("449.00", "AED", "د.إ"),
      inStock: true, imageIndex: 1,
    },
    {
      // The dead combination — this is what dims "Sand" the moment you pick Max.
      id: "v4", code: "VP-SND-MAX", varietyKey: "color:sand|model:max",
      selection: [{ key: "color", value: "sand" }, { key: "model", value: "max" }],
      price: money("389.00", "AED", "د.إ"), compareAtPrice: money("549.00", "AED", "د.إ"),
      inStock: false, imageIndex: 1,
    },
    {
      id: "v5", code: "VP-SLT-PRO", varietyKey: "color:slate|model:pro",
      selection: [{ key: "color", value: "slate" }, { key: "model", value: "pro" }],
      price: money("279.00", "AED", "د.إ"), compareAtPrice: money("429.00", "AED", "د.إ"),
      inStock: true, imageIndex: 2,
    },
    {
      id: "v6", code: "VP-SLT-MAX", varietyKey: "color:slate|model:max",
      selection: [{ key: "color", value: "slate" }, { key: "model", value: "max" }],
      price: money("369.00", "AED", "د.إ"), compareAtPrice: money("529.00", "AED", "د.إ"),
      inStock: true, imageIndex: 2,
    },
  ],
  trust: [
    { icon: "truck", title: "Free delivery", sub: "UAE-wide" },
    { icon: "shield", title: "2-year warranty", sub: "Official" },
    { icon: "bolt", title: "Ships today", sub: "Order by 4pm" },
  ],
  payments: [
    { value: "cod", title: "Cash on delivery", sub: "Pay the courier", tag: "Most chosen" },
    { value: "card", title: "Card / Apple Pay", sub: "Encrypted checkout" },
  ],
  cities: [
    "Dubai", "Abu Dhabi", "Sharjah", "Ajman", "Ras Al Khaimah",
    "Fujairah", "Umm Al Quwain", "Al Ain",
  ],
  phoneCodes: GULF_CODES,
  defaultPhoneCode: "+971",
  reviews: null,
  details: [
    {
      icon: "list",
      title: "What's in the box",
      html:
        "<p>Pods, charging case, three silicone tip sizes, USB-C cable and a two-year " +
        "regional warranty card.</p>",
    },
    {
      icon: "star",
      title: "Specifications",
      html:
        '<dl class="lp-specs"><div><dt>Battery</dt><dd>8h + 32h case</dd></div>' +
        "<div><dt>Noise cancelling</dt><dd>up to 42 dB</dd></div>" +
        "<div><dt>Water resistance</dt><dd>IPX5</dd></div>" +
        "<div><dt>Charging</dt><dd>USB-C + wireless</dd></div></dl>",
    },
    {
      icon: "help",
      title: "Common questions",
      html:
        "<p><b>Do they work with Android?</b><br>Yes — standard Bluetooth 5.3, no app required.</p>" +
        "<p><b>When am I charged?</b><br>Only when the courier hands you the box.</p>",
    },
  ],
  footerHtml: "Volt Audio FZ-LLC · Dubai Silicon Oasis<br>Support 9am – 9pm GST · © 2026",
  offerEndsAt: null, // no countdown on this one — proves the block is optional
  freeShipping: true,
  flags: { ...ALL_ON, urgency: false },
  copy: null,
  // Empty on purpose: a demo page must not carry a real ad-platform id, and
  // an invented one would fire events at an account nobody owns.
  pixels: [],
  offers: [],
});

// ── 3 · Arabic RTL · no varieties at all ─────────────────────────────────────

const arganOil = (): LandingPage => ({
  id: "lp_demo_argan",
  slug: "argan-oil",
  template: "card",
  locale: "ar",
  merchantName: "دار الأركان الأصلي",
  merchantMark: "د",
  theme: THEME_BRONZE,
  title: "زيت الأركان المغربي الأصلي — ١٠٠ مل",
  badge: "وفّر ٣٧٪",
  images: [
    { url: "/lp-demo/argan-1.svg", alt: "زيت الأركان المغربي", width: 400, height: 400 },
    { url: "/lp-demo/argan-2.svg", alt: "زيت الأركان — عبوتان", width: 400, height: 400 },
    { url: "/lp-demo/argan-3.svg", alt: "زيت الأركان — طبيعي", width: 400, height: 400 },
  ],
  varieties: [],
  skus: [
    {
      id: "a1", code: "ARG-100", varietyKey: "",
      selection: [],
      price: money("119.00"), compareAtPrice: money("189.00"),
      inStock: true, imageIndex: 0,
    },
  ],
  trust: [
    { icon: "leaf", title: "عصر بارد", sub: "١٠٠٪ نقي" },
    { icon: "truck", title: "شحن مجاني", sub: "٢–٤ أيام" },
    { icon: "cash", title: "ادفع للمندوب", sub: "عند الاستلام" },
  ],
  payments: [
    { value: "cod", title: "الدفع عند الاستلام", sub: "تدفع نقداً للمندوب", tag: "الأكثر طلباً" },
  ],
  cities: [
    "الرياض", "جدة", "مكة المكرمة", "المدينة المنورة", "الدمام",
    "الخبر", "الطائف", "بريدة", "تبوك", "أبها",
  ],
  phoneCodes: GULF_CODES,
  defaultPhoneCode: "+966",
  reviews: {
    score: "٤٫٨",
    count: "٢٬٣١٤ تقييم",
    items: [
      { name: "أم يزيد — الرياض", text: "استخدمته شهر على الشعر والنتيجة واضحة. الرائحة طبيعية مو صناعية." },
      { name: "سارة — جدة", text: "وصلني خلال يومين ودفعت للمندوب. الزجاجة محكمة ومعها قطارة." },
    ],
  },
  details: [
    {
      icon: "list",
      title: "وصف المنتج",
      html:
        "<p>زيت أركان مغربي أصلي معصور على البارد من تعاونية نسائية في منطقة سوس. " +
        "غير مكرر وخالٍ من الإضافات والعطور الصناعية.</p>" +
        "<p>يُستخدم للشعر والبشرة والأظافر. زجاجة داكنة تحمي الزيت من الضوء، مع قطارة زجاجية.</p>",
    },
    {
      icon: "bag",
      title: "كيف تستلم طلبك؟",
      html:
        '<ol class="lp-steps"><li>تعبّي الاستمارة أعلاه.</li>' +
        "<li>يتصل بك موظفنا لتأكيد العنوان.</li>" +
        "<li>يصلك خلال ٢–٤ أيام عمل.</li>" +
        "<li>تدفع للمندوب عند الاستلام.</li></ol>",
    },
    {
      icon: "help",
      title: "أسئلة شائعة",
      html:
        "<p><b>هل الزيت مكرر؟</b><br>لا، غير مكرر ومعصور على البارد.</p>" +
        "<p><b>هل يصلح للوجه؟</b><br>نعم، للبشرة والشعر والأظافر.</p>",
    },
  ],
  footerHtml: "دار الأركان الأصلي · سجل تجاري ٤٠٣٠XXXXXX<br>جميع الحقوق محفوظة ٢٠٢٦",
  offerEndsAt: soon(),
  freeShipping: true,
  // rail off (nothing to pick), reviews on — a different block set entirely.
  flags: { ...ALL_ON, rail: false },
  copy: null,
  // Empty on purpose: a demo page must not carry a real ad-platform id, and
  // an invented one would fire events at an account nobody owns.
  pixels: [],
  offers: [],
});

// ── 4 · Arabic RTL · FLYER template — poster stack, no varieties ────────────

const PAN_THEME: LandingTheme = {
  brand: "#7a1f2b",
  brandDeep: "#5c1420",
  brandTint: "#fbe9cf",
  cta: "#7a1f2b",
  ctaHover: "#9a2c3a",
  brandDark: "#e0a83a",
  brandDeepDark: "#f4d9a8",
  brandTintDark: "#2a1210",
  ctaDark: "#e0a83a",
  ctaHoverDark: "#f0be5c",
};

/**
 * The `flyer` template's demo — three full-bleed ad-creative images stacked
 * edge to edge, then the order form. Nothing above the form is interactive:
 * every image is a plain `<a href="#lp-order">`, so the "tap any image → the
 * form" requirement costs the browser a CSS anchor scroll, not a line of
 * JavaScript. See `FlyerLanding` for the render.
 *
 * No varieties, no rail, no sticky bar, no reviews, no collapsed FAQ — the
 * flyer images already made the entire pitch (headline, benefits, guarantee),
 * so this fixture leaves every optional block off on purpose. A merchant CAN
 * still turn `trust`/`reviews`/`details` on later; the form itself is never
 * optional, same rule as the card template.
 */
const flyerDeal = (): LandingPage => ({
  id: "lp_demo_flyer",
  slug: "flyer-deal",
  template: "flyer",
  locale: "ar",
  merchantName: "بيت المطبخ",
  merchantMark: "ب",
  theme: PAN_THEME,
  title: "طقم مقالي تفلون ٣ قطع",
  badge: "وفّر ٥٠٪",
  images: [
    { url: "/lp-demo/flyer-1.svg", alt: "عرض اليوم فقط — طقم مقالي تفلون ٣ قطع بـ٩٩ ريال", width: 1080, height: 1350 },
    { url: "/lp-demo/flyer-2.svg", alt: "مميزات طقم المقالي: تفلون ألماني، توزيع حرارة متساوٍ، مقاوم للخدش، ضمان سنتين", width: 1080, height: 1350 },
    { url: "/lp-demo/flyer-3.svg", alt: "ادفعي عند الاستلام — شحن سريع وإرجاع خلال ١٤ يوم", width: 1080, height: 1350 },
  ],
  varieties: [],
  skus: [
    {
      id: "f1", code: "PAN-SET-3", varietyKey: "",
      selection: [],
      price: money("99.00"), compareAtPrice: money("199.00"),
      inStock: true, imageIndex: 0,
    },
  ],
  trust: [],
  payments: [
    { value: "cod", title: "الدفع عند الاستلام", sub: "تدفعين نقداً للمندوب" },
  ],
  cities: [
    "الرياض", "جدة", "مكة المكرمة", "المدينة المنورة", "الدمام",
    "الخبر", "الطائف", "بريدة", "تبوك", "أبها",
  ],
  phoneCodes: GULF_CODES,
  defaultPhoneCode: "+966",
  reviews: null,
  details: [],
  footerHtml: "بيت المطبخ · سجل تجاري ٧٠١٠XXXXXX<br>جميع الحقوق محفوظة ٢٠٢٦",
  offerEndsAt: null,
  freeShipping: true,
  flags: {
    rail: false,
    trust: false,
    urgency: false,
    reviews: false,
    details: false,
    stickyBar: false,
    tapToForm: true,
    formFirst: false,
  },
  copy: null,
  // Empty on purpose: a demo page must not carry a real ad-platform id, and
  // an invented one would fire events at an account nobody owns.
  pixels: [],
  offers: [],
});

// ── 5 · Arabic RTL · EDITORIAL template — high-ticket, type-led ─────────────

const OUD_THEME: LandingTheme = {
  // Brass. The editorial template owns its ink/sand GROUNDS (they are the
  // template's identity); the merchant owns this accent, which is what the
  // rules, the price and the CTA take their colour from.
  brand: "#c9a227",
  brandDeep: "#8a6c18",
  brandTint: "#2a2a16",
  cta: "#c9a227",
  ctaHover: "#e6c65e",
  brandDark: "#c9a227",
  brandDeepDark: "#8a6c18",
  brandTintDark: "#2a2a16",
  ctaDark: "#c9a227",
  ctaHoverDark: "#e6c65e",
};

/**
 * The `editorial` template's demo — a 60ml oud parfum at 890 SAR.
 *
 * Deliberately the price the other two templates would destroy. A "وفّر ٥٠٪"
 * flash badge on an 890-riyal oud reads as counterfeit, which is exactly why
 * this template exists: no discount flag, no countdown, no urgency strip. The
 * pitch is the note pyramid, the concentration, and the size choice.
 *
 * Two sizes on a CHIP axis (no per-variety photography), so this fixture also
 * proves `lib/variants` drives a third, visually unrelated picker — the same
 * engine behind the card template's swatch rail.
 */
const oudRoyal = (): LandingPage => ({
  id: "lp_demo_oud",
  slug: "oud-royal",
  template: "editorial",
  locale: "ar",
  merchantName: "دار العنبر",
  merchantMark: "ع",
  theme: OUD_THEME,
  title: "عود ملكي — دهن العود الكمبودي",
  badge: null,
  images: [
    { url: "/lp-demo/oud-hero.svg", alt: "قارورة عود ملكي — دهن العود الكمبودي", width: 1080, height: 1350 },
    { url: "/lp-demo/oud-coffret.svg", alt: "عود ملكي مع علبة الإهداء", width: 1080, height: 1350 },
    { url: "/lp-demo/oud-detail.svg", alt: "تفصيل الغطاء النحاسي المنقوش", width: 1080, height: 1350 },
  ],
  varieties: [
    {
      key: "size",
      label: "الحجم",
      kind: "chip",
      values: [
        { value: "30", label: "٣٠ مل" },
        { value: "60", label: "٦٠ مل" },
        { value: "100", label: "١٠٠ مل" },
      ],
    },
  ],
  skus: [
    {
      id: "o1", code: "OUD-30", varietyKey: "size:30",
      selection: [{ key: "size", value: "30" }],
      price: money("540.00"), compareAtPrice: null,
      inStock: true, imageIndex: 0,
    },
    {
      id: "o2", code: "OUD-60", varietyKey: "size:60",
      selection: [{ key: "size", value: "60" }],
      price: money("890.00"), compareAtPrice: null,
      inStock: true, imageIndex: 0,
    },
    {
      // Sold out — proves the struck/dimmed treatment in the editorial skin.
      id: "o3", code: "OUD-100", varietyKey: "size:100",
      selection: [{ key: "size", value: "100" }],
      price: money("1390.00"), compareAtPrice: null,
      inStock: false, imageIndex: 0,
    },
  ],
  trust: [],
  payments: [
    { value: "cod", title: "الدفع عند الاستلام", sub: "تدفع للمندوب عند التسليم" },
    { value: "card", title: "بطاقة مدى أو فيزا", sub: "دفع آمن ومشفّر" },
  ],
  cities: [
    "الرياض", "جدة", "مكة المكرمة", "المدينة المنورة", "الدمام",
    "الخبر", "الظهران", "الطائف", "بريدة", "تبوك", "أبها", "الأحساء",
  ],
  phoneCodes: GULF_CODES,
  defaultPhoneCode: "+966",
  reviews: null,
  details: [],
  editorial: {
    eyebrow: "دار العنبر · مجموعة المؤسس",
    tiers: [
      { label: "المقدمة", values: ["زعفران", "برغموت", "هيل"] },
      { label: "القلب", values: ["وردة طائفية", "دهن عود كمبودي", "صندل"] },
      { label: "القاعدة", values: ["عنبر", "مسك أبيض", "خشب الأرز"] },
    ],
    story:
      "دهن عود كمبودي معتّق ست سنوات، يُقطَّر على دفعات صغيرة في مصنعنا بالرياض. " +
      "كل قارورة تُعبَّأ يدوياً وتُختم بالنحاس المنقوش، ولا نُنتج أكثر من مئتي قارورة في الموسم.",
    facts: [
      { label: "التركيز", value: "دهن — ١٠٠٪" },
      { label: "الثبات", value: "١٢ – ١٦ ساعة" },
      { label: "العائلة العطرية", value: "خشبي شرقي" },
      { label: "بلد المنشأ", value: "كمبوديا · تعبئة سعودية" },
    ],
  },
  footerHtml:
    "دار العنبر · سجل تجاري ١٠١٠XXXXXX<br>الرياض — طريق الملك عبدالعزيز · جميع الحقوق محفوظة ٢٠٢٦",
  offerEndsAt: null,
  freeShipping: true,
  flags: {
    rail: false,
    trust: false,
    // No countdown on an 890-riyal oud. A timer on a luxury price reads as a
    // scam and costs more conversions than it manufactures.
    urgency: false,
    reviews: false,
    details: false,
    stickyBar: true,
    tapToForm: true,
    formFirst: false,
  },
  copy: {
    orderTitle: "إتمام الطلب",
    orderPill: "شحن مجاني",
    submit: "أكّد الطلب",
    barCta: "اطلب الآن",
    tapHint: "اطلب الآن",
  },
  // Empty on purpose: a demo page must not carry a real ad-platform id, and
  // an invented one would fire events at an account nobody owns.
  pixels: [],
  offers: [],
});

/** Lazily built so `offerEndsAt` is relative to the request, not the build. */
export const LANDING_FIXTURES: Record<string, LandingPage> = new Proxy(
  {} as Record<string, LandingPage>,
  {
    get(_t, slug: string) {
      if (slug === "makeup-bag") return makeupBag();
      if (slug === "volt-pods") return voltPods();
      if (slug === "argan-oil") return arganOil();
      if (slug === "flyer-deal") return flyerDeal();
      if (slug === "oud-royal") return oudRoyal();
      return undefined;
    },
    has(_t, slug: string) {
      return ["makeup-bag", "volt-pods", "argan-oil", "flyer-deal", "oud-royal"].includes(slug);
    },
    ownKeys() {
      return ["makeup-bag", "volt-pods", "argan-oil", "flyer-deal", "oud-royal"];
    },
    getOwnPropertyDescriptor() {
      return { enumerable: true, configurable: true };
    },
  },
);

export const LANDING_FIXTURE_SLUGS = [
  "makeup-bag", "volt-pods", "argan-oil", "flyer-deal", "oud-royal",
];
