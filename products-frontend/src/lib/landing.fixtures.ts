import type { LandingPage, LandingTheme } from "./landing";

/**
 * Demo landing pages — the stand-in for `landingPage(slug)` until the resolver
 * ships. Reached ONLY when `NEXT_PUBLIC_LANDING_FIXTURES=1`; see
 * `fetchLandingPage`.
 *
 * These are not filler. Each one exercises a shape the real data will take, so
 * the page is proven against the range rather than against one happy row:
 *
 *   makeup-bag  Arabic RTL · ONE variety axis · one variety out of stock
 *   volt-pods   English LTR · TWO axes · a dead combination between them
 *   argan-oil   Arabic RTL · NO varieties · reviews on, rail off
 *
 * The third matters most: a product with no varieties at all is the common
 * case in COD, and it is the shape a picker written for variants tends to
 * break on.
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
});

// ── 2 · English LTR · two axes, one dead combination ─────────────────────────

const voltPods = (): LandingPage => ({
  id: "lp_demo_volt",
  slug: "volt-pods",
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
});

// ── 3 · Arabic RTL · no varieties at all ─────────────────────────────────────

const arganOil = (): LandingPage => ({
  id: "lp_demo_argan",
  slug: "argan-oil",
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
});

/** Lazily built so `offerEndsAt` is relative to the request, not the build. */
export const LANDING_FIXTURES: Record<string, LandingPage> = new Proxy(
  {} as Record<string, LandingPage>,
  {
    get(_t, slug: string) {
      if (slug === "makeup-bag") return makeupBag();
      if (slug === "volt-pods") return voltPods();
      if (slug === "argan-oil") return arganOil();
      return undefined;
    },
    has(_t, slug: string) {
      return ["makeup-bag", "volt-pods", "argan-oil"].includes(slug);
    },
    ownKeys() {
      return ["makeup-bag", "volt-pods", "argan-oil"];
    },
    getOwnPropertyDescriptor() {
      return { enumerable: true, configurable: true };
    },
  },
);

export const LANDING_FIXTURE_SLUGS = ["makeup-bag", "volt-pods", "argan-oil"];
