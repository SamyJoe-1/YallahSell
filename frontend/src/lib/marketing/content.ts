import type { Locale } from "@/lib/i18n";

/**
 * Marketing site content — the single source of truth for every string on the
 * public pages, in both locales. Components never hardcode copy; they read
 * `MARKETING[locale]`. English is the SSR/SEO baseline; Arabic renders after
 * the client locale toggle (same pattern as the dashboard shell).
 */

export const SITE = {
  name: "ClickShare",
  url: "https://clickshare.store",
  email: "info@clickshare.store",
  phone: "+966501234567",
  phoneDisplay: "+(966) 50 123 4567",
  whatsapp: "https://wa.me/966570473343",
  whatsappDisplay: "+(966) 57 047 3343",
  /** TODO(owner): real Telegram community invite link. */
  telegram: "https://t.me/clickshare",
  /** TODO(owner): the actual intro video ID from the ClickShare channel. */
  youtubeVideoId: "dQw4w9WgXcQ",
  youtubeChannel: "https://www.youtube.com/channel/UCm9SampX2MEPb4e3vK4s0-Q",
} as const;

export const SOCIAL_LINKS = [
  { id: "facebook", label: "Facebook", href: "https://www.facebook.com/ClickShareOfficial" },
  { id: "tiktok", label: "TikTok", href: "https://www.tiktok.com/@clickshare" },
  { id: "linkedin", label: "LinkedIn", href: "https://www.linkedin.com/company/102389305" },
  { id: "x", label: "X", href: "https://x.com/clicksharehq" },
  { id: "snapchat", label: "Snapchat", href: "https://snapchat.com/t/qMtX8yZ5" },
  { id: "instagram", label: "Instagram", href: "https://www.instagram.com/clickshareofficial" },
  { id: "pinterest", label: "Pinterest", href: "https://www.pinterest.com/clicksharehq" },
  { id: "youtube", label: "YouTube", href: SITE.youtubeChannel },
  { id: "whatsapp", label: "WhatsApp", href: SITE.whatsapp },
] as const;
export type SocialId = (typeof SOCIAL_LINKS)[number]["id"];

export const SERVICE_SLUGS = [
  "dropshipping",
  "sourcing",
  "warehousing",
  "logistics",
  "call-center",
  "b2b-sales",
] as const;
export type ServiceSlug = (typeof SERVICE_SLUGS)[number];

export interface PublicRoute {
  path: string;
  /** Mirrors the page's own `robots` metadata — keep the two in step. */
  index: boolean;
  changeFrequency: "weekly" | "monthly" | "yearly";
  priority: number;
  /** Required whenever `index` is false, so exclusions stay deliberate. */
  noindexReason?: string;
}

/**
 * Every public route the site serves — the single source of truth for
 * `app/sitemap.ts` and `app/llms.txt`. Adding a page here (and nowhere else)
 * is what puts it in the sitemap, so a new route can't silently go missing.
 *
 * `index: false` routes are still real, linked, crawlable pages. They are
 * withheld from the sitemap because their page metadata sets `noindex`, and
 * listing a noindex URL in a sitemap is a contradictory signal to crawlers.
 * Authenticated routes (`/dashboard`, `/login`, …) are not public and live in
 * the `disallow` list in `app/robots.ts` instead.
 */
export const PUBLIC_ROUTES: PublicRoute[] = [
  { path: "/", index: true, changeFrequency: "weekly", priority: 1 },
  ...SERVICE_SLUGS.map(
    (slug): PublicRoute => ({
      path: `/services/${slug}`,
      index: true,
      changeFrequency: "monthly",
      priority: 0.8,
    }),
  ),
  { path: "/about", index: true, changeFrequency: "monthly", priority: 0.7 },
  { path: "/faq", index: true, changeFrequency: "monthly", priority: 0.7 },
  { path: "/contact", index: true, changeFrequency: "yearly", priority: 0.6 },
  {
    path: "/products",
    index: false,
    changeFrequency: "weekly",
    priority: 0.5,
    noindexReason: "Coming soon — no real catalog to index yet.",
  },
  {
    path: "/affiliate",
    index: false,
    changeFrequency: "monthly",
    priority: 0.5,
    noindexReason: "Coming soon — programme terms not published yet.",
  },
  {
    path: "/academy",
    index: false,
    changeFrequency: "monthly",
    priority: 0.5,
    noindexReason: "Coming soon — no course content yet.",
  },
  {
    path: "/privacy",
    index: false,
    changeFrequency: "yearly",
    priority: 0.3,
    noindexReason: "TODO(owner): clause bodies pending legal counsel.",
  },
  {
    path: "/terms",
    index: false,
    changeFrequency: "yearly",
    priority: 0.3,
    noindexReason: "TODO(owner): clause bodies pending legal counsel.",
  },
];

/**
 * GCC coverage strip in the hero. `short` keeps all six chips on one line;
 * the full name still reaches assistive tech via the flag's alt text.
 */
export const GULF_COUNTRIES = [
  { code: "sa", en: "Saudi Arabia", ar: "السعودية", shortEn: "KSA", shortAr: "السعودية" },
  { code: "ae", en: "United Arab Emirates", ar: "الإمارات", shortEn: "UAE", shortAr: "الإمارات" },
  { code: "kw", en: "Kuwait", ar: "الكويت", shortEn: "Kuwait", shortAr: "الكويت" },
  { code: "qa", en: "Qatar", ar: "قطر", shortEn: "Qatar", shortAr: "قطر" },
  { code: "bh", en: "Bahrain", ar: "البحرين", shortEn: "Bahrain", shortAr: "البحرين" },
  { code: "om", en: "Oman", ar: "عُمان", shortEn: "Oman", shortAr: "عُمان" },
] as const;

export interface ServiceCard {
  slug: ServiceSlug;
  name: string;
  tagline: string;
  /** Card button label — phrased for what that specific service asks of you. */
  cta: string;
}

export interface ServicePageContent {
  name: string;
  headline: string;
  intro: string;
  features: { title: string; body: string }[];
}

export interface MarketingContent {
  topbar: { whatsapp: string; language: string };
  nav: {
    services: string;
    products: string;
    affiliate: string;
    academy: string;
    community: string;
    signIn: string;
    startNow: string;
    openMenu: string;
    closeMenu: string;
  };
  hero: {
    badge: string;
    title: string;
    titleAccent: string;
    subtitle: string;
    ctaPrimary: string;
    ctaSecondary: string;
    watchVideo: string;
    videoTitle: string;
    countriesLabel: string;
  };
  services: {
    kicker: string;
    title: string;
    subtitle: string;
    learnMore: string;
    cards: ServiceCard[];
  };
  whyUs: {
    kicker: string;
    title: string;
    subtitle: string;
    /** items[0] is the feature tile (large, brand gradient) in the bento. */
    items: { title: string; body: string }[];
  };
  stats: {
    title: string;
    /** `value` is parsed for count-up: prefix + number + suffix. */
    items: { value: string; label: string }[];
  };
  faq: {
    title: string;
    items: { q: string; a: string }[];
  };
  cta: {
    title: string;
    body: string;
    button: string;
    whatsapp: string;
  };
  footer: {
    about: string;
    followUs: string;
    pagesTitle: string;
    contactTitle: string;
    location: string;
    links: { label: string; href: string }[];
    rights: string;
  };
  comingSoon: {
    title: string;
    body: string;
    back: string;
  };
  aboutPage: {
    kicker: string;
    title: string;
    intro: string;
    missionTitle: string;
    missionBody: string;
    visionTitle: string;
    visionBody: string;
    valuesTitle: string;
    values: { title: string; body: string }[];
  };
  contactPage: {
    kicker: string;
    title: string;
    intro: string;
    emailLabel: string;
    phoneLabel: string;
    whatsappLabel: string;
    addressLabel: string;
    hoursLabel: string;
    hoursValue: string;
    responseNote: string;
  };
  faqPage: {
    kicker: string;
    intro: string;
    stillStuck: string;
    contactUs: string;
  };
  /**
   * Legal pages. Section bodies are deliberately NOT stored here — the real
   * clauses must come from the owner's counsel, so both pages render their
   * headings plus `draftNotice` and stay noindex until the copy lands.
   */
  legal: {
    draftNotice: string;
    privacyTitle: string;
    privacyIntro: string;
    privacySections: string[];
    termsTitle: string;
    termsIntro: string;
    termsSections: string[];
  };
  servicePage: {
    kicker: string;
    ctaTitle: string;
    ctaButton: string;
    otherServices: string;
  };
  servicePages: Record<ServiceSlug, ServicePageContent>;
}

const en: MarketingContent = {
  topbar: { whatsapp: "WhatsApp", language: "Language" },
  nav: {
    services: "Services",
    products: "Products",
    affiliate: "Affiliate Program",
    academy: "Academy",
    community: "Community",
    signIn: "Sign in",
    startNow: "Start now",
    openMenu: "Open menu",
    closeMenu: "Close menu",
  },
  hero: {
    badge: "15 years of e-commerce expertise",
    title: "Sell across the Gulf.",
    titleAccent: "We handle the rest.",
    subtitle:
      "ClickShare is a Saudi platform that gives you everything an online business needs in one place — winning products, storage, shipping, call center, and cash-on-delivery collection — with zero upfront costs.",
    ctaPrimary: "Start now",
    ctaSecondary: "Explore our services",
    watchVideo: "Watch how ClickShare works",
    videoTitle: "ClickShare in 90 seconds",
    countriesLabel: "Delivering across the Gulf",
  },
  services: {
    kicker: "What we do",
    title: "One partner. Every service your store needs.",
    subtitle:
      "Everything is done in-house — no intermediaries — which means speed, accuracy, and one team accountable for every step.",
    learnMore: "Learn more",
    cards: [
      {
        slug: "dropshipping",
        name: "Dropshipping",
        tagline:
          "Sell +1,800 ready-to-market products with no inventory and no upfront costs — you set the price, we do the rest.",
        cta: "Start selling",
      },
      {
        slug: "sourcing",
        name: "Sourcing",
        tagline:
          "We source products from anywhere in the world, handle customs clearance, and secure the best prices and quality.",
        cta: "Source a product",
      },
      {
        slug: "warehousing",
        name: "Warehousing & Fulfillment",
        tagline:
          "13 warehouses with cold and specialized storage — receiving, packing, and preparing every order with care.",
        cta: "Store with us",
      },
      {
        slug: "logistics",
        name: "Shipping & Logistics",
        tagline:
          "Fast, tracked delivery across the GCC by air, sea, and land — with real-time tracking from door to door.",
        cta: "Ship an order",
      },
      {
        slug: "call-center",
        name: "Call Center & Customer Care",
        tagline:
          "Our team confirms orders, answers your customers 24/7, and handles after-sales service in your name.",
        cta: "Get a team",
      },
      {
        slug: "b2b-sales",
        name: "B2B Sales",
        tagline:
          "A dedicated phone-sales team that manages the full corporate sales cycle professionally to grow your revenue.",
        cta: "Grow revenue",
      },
    ],
  },
  whyUs: {
    kicker: "",
    title:
      "Why ClickShare: no upfront cost, proven products, and every operation run in-house.",
    subtitle: "",
    items: [
      {
        title: "No upfront costs",
        body: "Start selling without paying any fees or operating costs — you pay only when you make sales.",
      },
      {
        title: "High-demand products, high margins",
        body: "A curated catalog of trending products the market actually wants, so you sell with confidence and profit smartly.",
      },
      {
        title: "Everything in-house",
        body: "Sourcing, storage, shipping, and support run by one team under one roof — no intermediaries, no finger-pointing.",
      },
      {
        title: "Get paid your way",
        body: "Withdraw your profits anytime through flexible payout methods, with full transparency in your dashboard.",
      },
    ],
  },
  stats: {
    title: "The numbers speak for us",
    items: [
      { value: "+10K", label: "Active sellers" },
      { value: "13", label: "Warehouses across the region" },
      { value: "+1,800", label: "Product varieties" },
      { value: "24/7", label: "Technical support" },
    ],
  },
  faq: {
    title: "Common Questions",
    items: [
      {
        q: "Who are ClickShare services suitable for?",
        a: "Anyone with an online project who wants to run it professionally — store owners, digital marketers, or brands looking for a reliable partner in daily operations.",
      },
      {
        q: "Do I need prior experience to start?",
        a: "Not at all. All you need is an idea or an existing online project — the ClickShare team handles the rest, from customer communication to order management and shipping.",
      },
      {
        q: "Do you offer cash on delivery?",
        a: "Yes. We offer cash on delivery across the Gulf to give your customers flexibility and raise your purchase completion rate.",
      },
      {
        q: "Is ClickShare a technology or a logistics company?",
        a: "Both. ClickShare combines technology and logistics — order management, customer communication, storage, and shipping — all in one place.",
      },
      {
        q: "When do I receive my profits?",
        a: "Anytime you like. Withdrawals are handled easily and transparently through the platform, so you never wait long.",
      },
    ],
  },
  cta: {
    title: "Are You Ready to Start?",
    body: "Contact now with our customer service representative to get more details. Request more information about our services to meet your business needs.",
    button: "Start now",
    whatsapp: "Chat on WhatsApp",
  },
  footer: {
    about:
      "ClickShare is a Saudi platform specialized in dropshipping and its services, providing smart solutions for your e-commerce — from product selection to delivery, technical support and profit collection.",
    followUs: "Follow us",
    pagesTitle: "Quick links",
    contactTitle: "Contact us",
    location: "Riyadh, Kingdom of Saudi Arabia",
    links: [
      { label: "Home", href: "/" },
      { label: "Services", href: "/#services" },
      { label: "Products", href: "/products" },
      { label: "Affiliate Program", href: "/affiliate" },
      { label: "Academy", href: "/academy" },
      { label: "About us", href: "/about" },
      { label: "Contact us", href: "/contact" },
      { label: "FAQ", href: "/faq" },
      { label: "Privacy Policy", href: "/privacy" },
      { label: "Terms of Service", href: "/terms" },
    ],
    rights: "All rights reserved.",
  },
  comingSoon: {
    title: "Coming soon",
    body: "We are building this page right now. Follow us or join the community to be the first to know when it goes live.",
    back: "Back to home",
  },
  aboutPage: {
    kicker: "About ClickShare",
    title: "One partner between you and every operation your store needs.",
    intro:
      "ClickShare is a Saudi platform built on 15 years of e-commerce experience. We bring sourcing, storage, shipping, order confirmation and customer care under one roof, so sellers across the Gulf can grow without building an operations team of their own.",
    missionTitle: "Our mission",
    missionBody:
      "To remove every operational barrier between a seller and their first order — no inventory to buy, no warehouse to rent, no team to hire. You choose the product and set the price; we run everything behind it.",
    visionTitle: "Our vision",
    visionBody:
      "To be the operational backbone of e-commerce across the Gulf — the layer thousands of stores quietly run on, from the first order to nationwide scale.",
    valuesTitle: "What we stand for",
    values: [
      {
        title: "Everything in-house",
        body: "Sourcing, warehousing, shipping and support are run by one team under one roof. No intermediaries, and no finger-pointing when something goes wrong.",
      },
      {
        title: "Transparency by default",
        body: "Live order status, real tracking and clear payouts in your dashboard. You always know where your orders and your money stand.",
      },
      {
        title: "Regional reach",
        body: "13 warehouses and cash-on-delivery coverage across Saudi Arabia, the UAE, Kuwait, Qatar, Bahrain and Oman.",
      },
      {
        title: "Partnership, not a vendor relationship",
        body: "We only grow when you do. Our team treats your customers as our own, because your delivery rate is our scorecard too.",
      },
    ],
  },
  contactPage: {
    kicker: "Contact us",
    title: "Talk to a real person.",
    intro:
      "Questions about a service, a quote, or getting started? Reach us on whichever channel suits you — our team answers in Arabic and English.",
    emailLabel: "Email us",
    phoneLabel: "Call us",
    whatsappLabel: "WhatsApp",
    addressLabel: "Head office",
    hoursLabel: "Support hours",
    hoursValue: "Technical support 24/7 · Sales team Sunday–Thursday, 9:00–18:00 (AST)",
    responseNote:
      "WhatsApp is the fastest route — most messages get a reply within the hour during business days.",
  },
  faqPage: {
    kicker: "Help centre",
    intro:
      "The questions sellers ask us most, answered. If yours isn't here, our team is one message away.",
    stillStuck: "Still have a question?",
    contactUs: "Contact our team",
  },
  legal: {
    draftNotice:
      "This section is being finalised with our legal counsel and is not yet in force. For any question about how ClickShare handles your data or your agreement with us, please contact us directly and we will answer in writing.",
    privacyTitle: "Privacy Policy",
    privacyIntro:
      "How ClickShare collects, uses, stores and protects personal data belonging to sellers and their customers across the Gulf.",
    privacySections: [
      "Information we collect",
      "How we use your information",
      "Cash-on-delivery and payment data",
      "Sharing with delivery partners and carriers",
      "Cookies and analytics",
      "Data retention and storage location",
      "Your rights under Saudi PDPL",
      "Security measures",
      "Changes to this policy",
      "How to contact us",
    ],
    termsTitle: "Terms of Service",
    termsIntro:
      "The agreement governing your use of the ClickShare platform, our fulfilment and logistics services, and payouts.",
    termsSections: [
      "Acceptance of these terms",
      "Eligibility and account registration",
      "Seller obligations and prohibited products",
      "Orders, pricing and cash on delivery",
      "Shipping, delivery and returns",
      "Fees, wallet and payout terms",
      "Service availability and support",
      "Limitation of liability",
      "Suspension and termination",
      "Governing law and dispute resolution",
    ],
  },
  servicePage: {
    kicker: "Our services",
    ctaTitle: "Want this handled for your business?",
    ctaButton: "Start now",
    otherServices: "Explore other services",
  },
  servicePages: {
    dropshipping: {
      name: "Dropshipping",
      headline: "Sell without inventory. Profit without limits.",
      intro:
        "Pick from +1,800 ready-to-market products with photos and descriptions prepared for you, set your own price, and we handle storage, shipping, collection, and customer care — you only pay when you sell.",
      features: [
        {
          title: "Flexible pricing",
          body: "Set your own prices and keep the margin that suits your business — total freedom, no restrictions.",
        },
        {
          title: "Seamless store integration",
          body: "Connect your store to our platform and manage all sales and sourcing from one unified dashboard.",
        },
        {
          title: "Detailed performance reports",
          body: "Accurate, regular reports on your results and growth indicators for confident, data-driven decisions.",
        },
        {
          title: "Growth & funding support",
          body: "Your growth is our investment — tailored financing options to help you scale even faster.",
        },
      ],
    },
    sourcing: {
      name: "Sourcing",
      headline: "The best products, from anywhere in the world.",
      intro:
        "We source your products globally, negotiate the best prices, verify quality, and handle every customs-clearance detail — so you start your business with confidence.",
      features: [
        {
          title: "Global supplier network",
          body: "Sourcing from anywhere in the world with the best prices and verified quality.",
        },
        {
          title: "Customs clearance included",
          body: "All paperwork and clearance handled end-to-end by our specialists.",
        },
        {
          title: "Quality control",
          body: "Every batch is inspected before it enters our warehouses.",
        },
      ],
    },
    warehousing: {
      name: "Warehousing & Fulfillment",
      headline: "13 warehouses, ready for your products.",
      intro:
        "Our warehouses are equipped with the latest technology for cold and specialized storage — and our fulfillment team receives, packs, and prepares every order to reach your customer in perfect condition.",
      features: [
        {
          title: "Cold & specialized storage",
          body: "Modern facilities accommodating all types of goods with the highest safety standards.",
        },
        {
          title: "Careful packing & packaging",
          body: "From receiving goods to packaging, every step is done in-house with precision.",
        },
        {
          title: "Organized and accessible",
          body: "Safe, organized systems that maintain product quality and ease of access.",
        },
      ],
    },
    logistics: {
      name: "Shipping & Logistics",
      headline: "From our door to your customer's — fast.",
      intro:
        "Fast and secure domestic and international shipping by air, sea, and land, with real-time tracking on every order — so products arrive on time, at the best cost.",
      features: [
        {
          title: "GCC-wide coverage",
          body: "Reliable delivery across Saudi Arabia, UAE, Kuwait, Qatar, Bahrain, and Oman.",
        },
        {
          title: "Real-time tracking",
          body: "Follow every order from the moment it ships until it reaches the customer — from your dashboard.",
        },
        {
          title: "Air, sea & land",
          body: "The right route at the right cost, domestic and international.",
        },
      ],
    },
    "call-center": {
      name: "Call Center & Customer Care",
      headline: "Your customers, cared for 24/7 — in your name.",
      intro:
        "Relax and leave inquiries, order confirmations, and complaints to us. Our dedicated team handles follow-ups and after-sales service with flexibility and precision — an experience that reflects your professionalism.",
      features: [
        {
          title: "Order confirmation calls",
          body: "We confirm every order by phone to cut returns and raise your delivery rate.",
        },
        {
          title: "24/7 customer support",
          body: "A support team always available to answer your customers and solve any problem.",
        },
        {
          title: "After-sales service",
          body: "Follow-ups, returns, and complaints handled end-to-end on your behalf.",
        },
      ],
    },
    "b2b-sales": {
      name: "B2B Sales",
      headline: "A professional sales team, selling for you.",
      intro:
        "Our specialized corporate-sales team manages the entire phone-sales process with high professionalism — ensuring the best results and increased revenue for your business.",
      features: [
        {
          title: "Full sales cycle",
          body: "From first call to closed deal — managed entirely by our specialists.",
        },
        {
          title: "Trained professionals",
          body: "A team that speaks for your brand politely, precisely, and persuasively.",
        },
        {
          title: "Measurable results",
          body: "Clear reporting on calls, conversions, and revenue impact.",
        },
      ],
    },
  },
};

const ar: MarketingContent = {
  topbar: { whatsapp: "واتساب", language: "اللغة" },
  nav: {
    services: "خدماتنا",
    products: "المنتجات",
    affiliate: "برنامج المسوّقين",
    academy: "الأكاديمية",
    community: "مجتمعنا",
    signIn: "تسجيل الدخول",
    startNow: "ابدأ الآن",
    openMenu: "فتح القائمة",
    closeMenu: "إغلاق القائمة",
  },
  hero: {
    badge: "خبرة ١٥ عامًا في التجارة الإلكترونية",
    title: "بِع في كل الخليج.",
    titleAccent: "ونحن نتكفّل بالباقي.",
    subtitle:
      "كليك شير منصة سعودية تمنحك كل ما يحتاجه متجرك في مكان واحد — منتجات رابحة، تخزين، شحن، مركز اتصال، وتحصيل الدفع عند الاستلام — دون أي تكاليف مقدّمة.",
    ctaPrimary: "ابدأ الآن",
    ctaSecondary: "استكشف خدماتنا",
    watchVideo: "شاهد كيف تعمل كليك شير",
    videoTitle: "كليك شير في ٩٠ ثانية",
    countriesLabel: "نوصل في كل دول الخليج",
  },
  services: {
    kicker: "ماذا نقدم",
    title: "شريك واحد… لكل خدمة يحتاجها متجرك.",
    subtitle:
      "كل خدماتنا تتم داخليًا وبدون وسطاء، ما يمنحك السرعة والدقة وفريقًا واحدًا مسؤولًا عن كل خطوة.",
    learnMore: "اعرف المزيد",
    cards: [
      {
        slug: "dropshipping",
        name: "دروبشيبينغ",
        tagline:
          "بِع أكثر من ١٨٠٠ منتج جاهز للتسويق بدون مخزون وبدون تكاليف مقدّمة — أنت تحدد السعر ونحن نتولى الباقي.",
        cta: "ابدأ البيع",
      },
      {
        slug: "sourcing",
        name: "التوريد",
        tagline:
          "نوفر منتجاتك من أي مكان في العالم، ونتولى التخليص الجمركي، ونضمن أفضل الأسعار والجودة.",
        cta: "وفّر منتجك",
      },
      {
        slug: "warehousing",
        name: "التخزين والتجهيز",
        tagline:
          "١٣ مستودعًا بتخزين بارد ومتخصص — استلام وتغليف وتجهيز كل طلب بعناية.",
        cta: "خزّن معنا",
      },
      {
        slug: "logistics",
        name: "الشحن والتوصيل",
        tagline:
          "توصيل سريع ومتتبع في كل دول الخليج جوًا وبحرًا وبرًا — بتتبع لحظي من الباب إلى الباب.",
        cta: "اشحن طلبك",
      },
      {
        slug: "call-center",
        name: "مركز الاتصال وخدمة العملاء",
        tagline:
          "فريقنا يؤكد الطلبات ويرد على عملائك على مدار الساعة ويتولى خدمة ما بعد البيع باسمك.",
        cta: "احصل على فريق",
      },
      {
        slug: "b2b-sales",
        name: "مبيعات الشركات B2B",
        tagline:
          "فريق مبيعات هاتفية متخصص يدير دورة البيع كاملة باحترافية لزيادة إيراداتك.",
        cta: "ضاعف إيراداتك",
      },
    ],
  },
  whyUs: {
    kicker: "",
    title: "لماذا كليك شير: بلا تكاليف مقدّمة، منتجات مجرّبة، وكل العمليات تُدار داخليًا.",
    subtitle: "",
    items: [
      {
        title: "بدون تكاليف مقدّمة",
        body: "ابدأ البيع دون دفع أي رسوم أو تكاليف تشغيل — تدفع فقط عندما تبيع.",
      },
      {
        title: "منتجات مطلوبة بهوامش عالية",
        body: "تشكيلة مختارة من المنتجات الرائجة التي يطلبها السوق فعلًا، لتبيع بثقة وتربح بذكاء.",
      },
      {
        title: "كل شيء داخليًا",
        body: "التوريد والتخزين والشحن والدعم بفريق واحد وتحت سقف واحد — بلا وسطاء وبلا تنصّل من المسؤولية.",
      },
      {
        title: "اسحب أرباحك بطريقتك",
        body: "اسحب أرباحك في أي وقت بوسائل دفع مرنة وبشفافية كاملة من لوحة تحكمك.",
      },
    ],
  },
  stats: {
    title: "الأرقام تتحدث عنا",
    items: [
      { value: "+10K", label: "بائع نشط" },
      { value: "13", label: "مستودعًا في المنطقة" },
      { value: "+1,800", label: "صنف من المنتجات" },
      { value: "24/7", label: "دعم فني" },
    ],
  },
  faq: {
    title: "الأسئلة الشائعة",
    items: [
      {
        q: "لمن تناسب خدمات كليك شير؟",
        a: "لكل من لديه مشروع إلكتروني ويريد إدارته باحترافية — أصحاب المتاجر، والمسوّقون الرقميون، والعلامات التجارية الباحثة عن شريك موثوق في العمليات اليومية.",
      },
      {
        q: "هل أحتاج خبرة سابقة للبدء؟",
        a: "إطلاقًا. كل ما تحتاجه فكرة أو مشروع إلكتروني قائم، وفريق كليك شير يتولى الباقي — من التواصل مع العملاء إلى إدارة الطلبات والشحن.",
      },
      {
        q: "هل تقدمون الدفع عند الاستلام؟",
        a: "نعم، نوفر الدفع عند الاستلام في كل دول الخليج لمنح عملائك مرونة أكبر ورفع نسبة إتمام الشراء.",
      },
      {
        q: "هل كليك شير شركة تقنية أم لوجستية؟",
        a: "نحن الاثنان معًا! نجمع بين التقنية والخدمات اللوجستية — إدارة الطلبات والتواصل مع العملاء والتخزين والشحن في مكان واحد.",
      },
      {
        q: "متى أستلم أرباحي؟",
        a: "في أي وقت تشاء. تتم عمليات السحب بسهولة وشفافية عبر المنصة، فلن تنتظر طويلًا.",
      },
    ],
  },
  cta: {
    title: "هل أنت جاهز للبدء؟",
    body: "تواصل الآن مع ممثل خدمة العملاء للحصول على مزيد من التفاصيل، واطلب معلومات إضافية عن خدماتنا بما يناسب احتياجات عملك.",
    button: "ابدأ الآن",
    whatsapp: "تواصل عبر واتساب",
  },
  footer: {
    about:
      "كليك شير منصة سعودية متخصصة في الدروبشيبينغ وخدماته، تقدم حلولًا ذكية لتجارتك الإلكترونية — من اختيار المنتج إلى التوصيل والدعم الفني وتحصيل الأرباح.",
    followUs: "تابعنا",
    pagesTitle: "روابط سريعة",
    contactTitle: "تواصل معنا",
    location: "الرياض، المملكة العربية السعودية",
    links: [
      { label: "الرئيسية", href: "/" },
      { label: "خدماتنا", href: "/#services" },
      { label: "المنتجات", href: "/products" },
      { label: "برنامج المسوّقين", href: "/affiliate" },
      { label: "الأكاديمية", href: "/academy" },
      { label: "من نحن", href: "/about" },
      { label: "تواصل معنا", href: "/contact" },
      { label: "الأسئلة الشائعة", href: "/faq" },
      { label: "سياسة الخصوصية", href: "/privacy" },
      { label: "شروط الخدمة", href: "/terms" },
    ],
    rights: "جميع الحقوق محفوظة.",
  },
  comingSoon: {
    title: "قريبًا",
    body: "نعمل على هذه الصفحة الآن. تابعنا أو انضم إلى مجتمعنا لتكون أول من يعرف عند إطلاقها.",
    back: "العودة للرئيسية",
  },
  aboutPage: {
    kicker: "عن كليك شير",
    title: "شريك واحد بينك وبين كل عملية يحتاجها متجرك.",
    intro:
      "كليك شير منصة سعودية مبنية على خبرة 15 عامًا في التجارة الإلكترونية. نجمع التوريد والتخزين والشحن وتأكيد الطلبات وخدمة العملاء تحت سقف واحد، ليتمكن التجار في الخليج من النمو دون بناء فريق تشغيل خاص بهم.",
    missionTitle: "رسالتنا",
    missionBody:
      "إزالة كل عائق تشغيلي بين التاجر وأول طلب له — لا مخزون تشتريه، ولا مستودع تستأجره، ولا فريق توظفه. أنت تختار المنتج وتحدد السعر، ونحن ندير كل ما خلف ذلك.",
    visionTitle: "رؤيتنا",
    visionBody:
      "أن نكون العمود التشغيلي للتجارة الإلكترونية في الخليج — الطبقة التي تعمل عليها آلاف المتاجر بهدوء، من أول طلب وحتى التوسع على مستوى المنطقة.",
    valuesTitle: "ما نؤمن به",
    values: [
      {
        title: "كل شيء داخليًا",
        body: "التوريد والتخزين والشحن والدعم يديرها فريق واحد تحت سقف واحد. بلا وسطاء، وبلا تبادل للاتهامات عند حدوث أي خلل.",
      },
      {
        title: "الشفافية أولًا",
        body: "حالة الطلب مباشرة، وتتبّع حقيقي، وأرباح واضحة في لوحة التحكم. تعرف دائمًا أين تقف طلباتك وأموالك.",
      },
      {
        title: "تغطية إقليمية",
        body: "13 مستودعًا وتغطية للدفع عند الاستلام في السعودية والإمارات والكويت وقطر والبحرين وعُمان.",
      },
      {
        title: "شراكة لا علاقة مورّد",
        body: "لا ننمو إلا بنموّك. فريقنا يتعامل مع عملائك كعملائه، لأن نسبة توصيلك هي مقياس نجاحنا أيضًا.",
      },
    ],
  },
  contactPage: {
    kicker: "تواصل معنا",
    title: "تحدث إلى شخص حقيقي.",
    intro:
      "لديك سؤال عن خدمة أو عرض سعر أو كيفية البدء؟ تواصل معنا عبر القناة التي تناسبك — فريقنا يجيب بالعربية والإنجليزية.",
    emailLabel: "راسلنا بالبريد",
    phoneLabel: "اتصل بنا",
    whatsappLabel: "واتساب",
    addressLabel: "المقر الرئيسي",
    hoursLabel: "ساعات الدعم",
    hoursValue: "الدعم الفني على مدار الساعة · فريق المبيعات من الأحد إلى الخميس، 9:00–18:00 (بتوقيت السعودية)",
    responseNote:
      "واتساب هو الأسرع — معظم الرسائل تصلها ردود خلال ساعة في أيام العمل.",
  },
  faqPage: {
    kicker: "مركز المساعدة",
    intro:
      "أكثر الأسئلة التي يطرحها التجار، مع إجاباتها. وإن لم تجد سؤالك هنا، فريقنا على بعد رسالة واحدة.",
    stillStuck: "ما زال لديك سؤال؟",
    contactUs: "تواصل مع فريقنا",
  },
  legal: {
    draftNotice:
      "يجري إعداد هذا القسم بالتنسيق مع مستشارنا القانوني ولم يدخل حيز التنفيذ بعد. لأي استفسار عن كيفية تعامل كليك شير مع بياناتك أو عن اتفاقيتك معنا، يُرجى التواصل معنا مباشرة وسنجيبك كتابيًا.",
    privacyTitle: "سياسة الخصوصية",
    privacyIntro:
      "كيف تجمع كليك شير البيانات الشخصية للتجار وعملائهم في الخليج وتستخدمها وتخزنها وتحميها.",
    privacySections: [
      "المعلومات التي نجمعها",
      "كيف نستخدم معلوماتك",
      "بيانات الدفع عند الاستلام",
      "المشاركة مع شركات الشحن والتوصيل",
      "ملفات الارتباط والتحليلات",
      "مدة الاحتفاظ بالبيانات ومكان تخزينها",
      "حقوقك بموجب نظام حماية البيانات الشخصية السعودي",
      "إجراءات الأمان",
      "التعديلات على هذه السياسة",
      "كيفية التواصل معنا",
    ],
    termsTitle: "شروط الخدمة",
    termsIntro:
      "الاتفاقية التي تحكم استخدامك لمنصة كليك شير وخدمات التخزين والشحن وصرف الأرباح.",
    termsSections: [
      "قبول هذه الشروط",
      "الأهلية وتسجيل الحساب",
      "التزامات التاجر والمنتجات المحظورة",
      "الطلبات والأسعار والدفع عند الاستلام",
      "الشحن والتوصيل والمرتجعات",
      "الرسوم والمحفظة وشروط صرف الأرباح",
      "توفر الخدمة والدعم",
      "حدود المسؤولية",
      "الإيقاف وإنهاء الخدمة",
      "القانون الحاكم وتسوية النزاعات",
    ],
  },
  servicePage: {
    kicker: "خدماتنا",
    ctaTitle: "تريد هذه الخدمة لعملك؟",
    ctaButton: "ابدأ الآن",
    otherServices: "استكشف بقية الخدمات",
  },
  servicePages: {
    dropshipping: {
      name: "دروبشيبينغ",
      headline: "بِع بدون مخزون… واربح بلا حدود.",
      intro:
        "اختر من بين أكثر من ١٨٠٠ منتج جاهز للتسويق بصور ووصف معدّين مسبقًا، وحدد سعرك بنفسك، ونحن نتولى التخزين والشحن والتحصيل وخدمة العملاء — لا تدفع إلا عندما تبيع.",
      features: [
        {
          title: "تسعير مرن",
          body: "حدد أسعارك واحتفظ بهامش الربح الذي يناسبك — حرية كاملة بلا قيود.",
        },
        {
          title: "ربط سلس بمتجرك",
          body: "اربط متجرك بمنصتنا وأدر كل عمليات البيع والتوريد من لوحة تحكم موحدة.",
        },
        {
          title: "تقارير أداء دقيقة",
          body: "تقارير منتظمة عن نتائجك ومؤشرات نموك لقرارات واثقة مبنية على البيانات.",
        },
        {
          title: "دعم النمو والتمويل",
          body: "نموك استثمارنا — خيارات تمويل مخصصة تساعدك على التوسع بشكل أسرع.",
        },
      ],
    },
    sourcing: {
      name: "التوريد",
      headline: "أفضل المنتجات… من أي مكان في العالم.",
      intro:
        "نوفر منتجاتك من أي مكان في العالم، ونتفاوض على أفضل الأسعار، ونتحقق من الجودة، ونتولى كل تفاصيل التخليص الجمركي — لتبدأ تجارتك بثقة.",
      features: [
        {
          title: "شبكة موردين عالمية",
          body: "توريد من أي مكان في العالم بأفضل الأسعار وجودة موثوقة.",
        },
        {
          title: "تخليص جمركي شامل",
          body: "كل الأوراق وإجراءات التخليص يتولاها مختصونا من البداية للنهاية.",
        },
        {
          title: "رقابة على الجودة",
          body: "كل شحنة تُفحص قبل دخولها مستودعاتنا.",
        },
      ],
    },
    warehousing: {
      name: "التخزين والتجهيز",
      headline: "١٣ مستودعًا جاهزة لمنتجاتك.",
      intro:
        "مستودعاتنا مجهزة بأحدث التقنيات للتخزين البارد والمتخصص، وفريق التجهيز يستلم ويغلف ويجهز كل طلب ليصل عميلك بحالة مثالية.",
      features: [
        {
          title: "تخزين بارد ومتخصص",
          body: "منشآت حديثة تستوعب كل أنواع البضائع بأعلى معايير السلامة.",
        },
        {
          title: "تغليف وتعبئة بعناية",
          body: "من استلام البضاعة إلى التغليف، كل خطوة تتم داخليًا وبدقة.",
        },
        {
          title: "تنظيم وسهولة وصول",
          body: "أنظمة آمنة ومنظمة تحافظ على جودة المنتجات وسهولة الوصول إليها.",
        },
      ],
    },
    logistics: {
      name: "الشحن والتوصيل",
      headline: "من بابنا إلى باب عميلك — بسرعة.",
      intro:
        "شحن محلي ودولي سريع وآمن جوًا وبحرًا وبرًا، مع تتبع لحظي لكل طلب — لتصل المنتجات في وقتها وبأفضل تكلفة.",
      features: [
        {
          title: "تغطية خليجية شاملة",
          body: "توصيل موثوق في السعودية والإمارات والكويت وقطر والبحرين وعُمان.",
        },
        {
          title: "تتبع لحظي",
          body: "تابع كل طلب من لحظة شحنه حتى وصوله للعميل — من لوحة تحكمك.",
        },
        {
          title: "جوًا وبحرًا وبرًا",
          body: "المسار الأنسب بالتكلفة الأنسب، محليًا ودوليًا.",
        },
      ],
    },
    "call-center": {
      name: "مركز الاتصال وخدمة العملاء",
      headline: "عملاؤك في أيدٍ أمينة على مدار الساعة — وباسمك.",
      intro:
        "ارتَح ودَع الاستفسارات وتأكيد الطلبات والشكاوى علينا. فريقنا المتخصص يتولى المتابعة وخدمة ما بعد البيع بمرونة ودقة — تجربة تعكس احترافيتك.",
      features: [
        {
          title: "مكالمات تأكيد الطلبات",
          body: "نؤكد كل طلب هاتفيًا لتقليل المرتجعات ورفع نسبة التسليم.",
        },
        {
          title: "دعم عملاء 24/7",
          body: "فريق دعم متاح دائمًا للرد على عملائك وحل أي مشكلة.",
        },
        {
          title: "خدمة ما بعد البيع",
          body: "المتابعات والمرتجعات والشكاوى تُدار كاملة نيابة عنك.",
        },
      ],
    },
    "b2b-sales": {
      name: "مبيعات الشركات B2B",
      headline: "فريق مبيعات محترف… يبيع نيابة عنك.",
      intro:
        "فريقنا المتخصص في مبيعات الشركات يدير عملية البيع الهاتفي كاملة باحترافية عالية — لضمان أفضل النتائج وزيادة إيرادات عملك.",
      features: [
        {
          title: "دورة بيع كاملة",
          body: "من أول مكالمة حتى إغلاق الصفقة — يديرها مختصونا بالكامل.",
        },
        {
          title: "محترفون مدرّبون",
          body: "فريق يتحدث باسم علامتك بلباقة ودقة وإقناع.",
        },
        {
          title: "نتائج قابلة للقياس",
          body: "تقارير واضحة عن المكالمات والتحويلات وأثرها على الإيرادات.",
        },
      ],
    },
  },
};

export const MARKETING: Record<Locale, MarketingContent> = { en, ar };
