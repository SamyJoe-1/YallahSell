import type { Locale } from "@/lib/i18n";
import enContent from "@/content/marketing/en.json";
import arContent from "@/content/marketing/ar.json";

/**
 * Marketing site content — the single source of truth for every string on the
 * public pages, in both locales. Components never hardcode copy; they read
 * `MARKETING[locale]`. English is the SSR/SEO baseline; Arabic renders after
 * the client locale toggle (same pattern as the dashboard shell).
 *
 * The actual copy lives in `src/content/marketing/{en,ar,ru}.json` — one file
 * per language, every string used on the static/marketing pages only (never
 * the dashboard, which has its own i18n in `lib/i18n.tsx`). `ru.json` exists
 * with the full key shape but empty values — not wired into `MARKETING` yet
 * since `Locale` is still `"en" | "ar"`; it's there for when a 3rd locale is
 * actually added.
 */

export const SITE = {
  name: "YallaSell",
  url: "https://yallasell.store",
  email: "info@yallasell.store",
  phone: "+966501234567",
  phoneDisplay: "+(966) 50 123 4567",
  whatsapp: "https://wa.me/966570473343",
  whatsappDisplay: "+(966) 57 047 3343",
  /** TODO(owner): real Telegram community invite link. */
  telegram: "https://t.me/yallasell",
  /** TODO(owner): the actual intro video ID from the YallaSell channel. */
  youtubeVideoId: "BipizCVXzgo",
  youtubeChannel: "https://www.youtube.com/channel/UCm9SampX2MEPb4e3vK4s0-Q",
} as const;

export const SOCIAL_LINKS = [
  { id: "facebook", label: "Facebook", href: "https://www.facebook.com/YallaSellOfficial" },
  { id: "tiktok", label: "TikTok", href: "https://www.tiktok.com/@yallasell" },
  { id: "linkedin", label: "LinkedIn", href: "https://www.linkedin.com/company/102389305" },
  { id: "x", label: "X", href: "https://x.com/yallasellhq" },
  { id: "snapchat", label: "Snapchat", href: "https://snapchat.com/t/qMtX8yZ5" },
  { id: "instagram", label: "Instagram", href: "https://www.instagram.com/yallasellofficial" },
  { id: "pinterest", label: "Pinterest", href: "https://www.pinterest.com/yallasellhq" },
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

const en: MarketingContent = enContent as MarketingContent;

const ar: MarketingContent = arContent as MarketingContent;

export const MARKETING: Record<Locale, MarketingContent> = { en, ar };
