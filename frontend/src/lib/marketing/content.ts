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
  name: "YallahSell",
  url: "https://yallahsell.com",
  email: "info@yallahsell.com",
  phone: "+966570473343",
  phoneDisplay: "+(966) 57 047 3343",
  whatsapp: "https://wa.me/966570473343",
  whatsappDisplay: "+(966) 57 047 3343",
  /** TODO(owner): real Telegram community invite link. */
  telegram: "https://t.me/YallahSell",
  /** TODO(owner): the actual intro video ID from the YallahSell channel. */
  youtubeVideoId: "BipizCVXzgo",
  youtubeChannel: "https://www.youtube.com/channel/UCm9SampX2MEPb4e3vK4s0-Q",
} as const;

export const SOCIAL_LINKS = [
  { id: "facebook", label: "Facebook", href: "https://www.facebook.com/YallahSellOfficial" },
  { id: "tiktok", label: "TikTok", href: "https://www.tiktok.com/@YallahSell" },
  // { id: "linkedin", label: "LinkedIn", href: "https://www.linkedin.com/company/102389305" },
  { id: "x", label: "X", href: "https://x.com/YallahSellhq" },
  // { id: "snapchat", label: "Snapchat", href: "https://snapchat.com/t/qMtX8yZ5" },
  { id: "instagram", label: "Instagram", href: "https://www.instagram.com/YallahSellofficial" },
  // { id: "pinterest", label: "Pinterest", href: "https://www.pinterest.com/YallahSellhq" },
  { id: "youtube", label: "YouTube", href: SITE.youtubeChannel },
  { id: "whatsapp", label: "WhatsApp", href: SITE.whatsapp },
] as const;
export type SocialId = (typeof SOCIAL_LINKS)[number]["id"];

export const SERVICE_SLUGS = ["dropshipping", "yallaship", "yallacare"] as const;
export type ServiceSlug = (typeof SERVICE_SLUGS)[number];

/**
 * Slug guard. Lives here rather than in a route file because BOTH locale routes
 * need it — and importing one `page.tsx` from another makes a page module do
 * double duty as a library, which is the kind of thing that survives until
 * someone adds a `"use client"` to it.
 */
export function isServiceSlug(slug: string): slug is ServiceSlug {
  return (SERVICE_SLUGS as readonly string[]).includes(slug);
}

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
 *
 * `/products` is deliberately absent: the catalog is a SEPARATE deployment on
 * `products.<domain>` with its own robots.txt and sitemap. It was listed here
 * as a noindex placeholder back when it was going to be a page in this app.
 * Leaving it meant this registry claimed ownership of a URL this app does not
 * serve — and `revalidatePath` in the content editor was quietly no-op'ing on
 * it after every save.
 */
export const PUBLIC_ROUTES: PublicRoute[] = [
  { path: "/", index: true, changeFrequency: "weekly", priority: 1 },
  { path: "/services", index: true, changeFrequency: "monthly", priority: 0.9 },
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
  { path: "/privacy", index: true, changeFrequency: "yearly", priority: 0.3 },
  { path: "/terms", index: true, changeFrequency: "yearly", priority: 0.3 },
  { path: "/refund", index: true, changeFrequency: "yearly", priority: 0.3 },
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

/**
 * Home-page teaser only — same three brands as `services.cards`
 * (Dropshipping, YallahShip, YallahCare), each with its own real detail page
 * at `/services/<slug>`. Kept as a separate copy set (not a re-render of
 * `services.cards`) because this is a shorter, hero-adjacent pitch while
 * `/services` is the full topical landing page — duplicate copy across the
 * two would leave search engines picking between them.
 */
export interface HomeServiceCard {
  id: "dropshipping" | "yallaship" | "yallacare";
  name: string;
  tagline: string;
  cta: string;
  href: string;
}

export interface ServicePageContent {
  name: string;
  headline: string;
  intro: string;
  features: { title: string; body: string }[];
}

/** Page-level title + meta description, per locale. */
export interface SeoEntry {
  title: string;
  description: string;
}

/**
 * Keys of the SEO block — one per fixed page. Service detail pages are absent
 * on purpose: their title and description are derived from the service's own
 * `name`, `headline` and `intro`, which are already written in both locales, so
 * a separate SEO string for them would be a second place to forget to update.
 */
export type SeoKey =
  | "home"
  | "services"
  | "about"
  | "faq"
  | "contact"
  | "academy"
  | "affiliate"
  | "privacy"
  | "terms"
  | "refund";

/** The three legal documents, keyed by their route slug. */
export type LegalDocKey = "privacy" | "terms" | "refund";

/**
 * A single rendered block inside a legal section. Deliberately small and
 * closed — every clause in the source documents maps to one of these, and the
 * renderer (`LegalDocView`) and the consent modal share one switch over them.
 */
export type LegalBlock =
  | { type: "p"; text: string }
  | { type: "subheading"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "code"; text: string }
  | { type: "quote"; text: string }
  | { type: "table"; head: string[]; rows: string[][] };

export interface LegalSection {
  /** Shown with an auto-incremented number; also the in-page anchor. */
  heading: string;
  blocks: LegalBlock[];
}

export interface LegalDoc {
  title: string;
  /** One sentence under the H1. */
  intro: string;
  /** "Effective date" value — e.g. "On acceptance". */
  effective: string;
  /** Who the document binds. */
  appliesTo: string;
  /** Unnumbered blocks rendered before section 1 (parties statement, etc.). */
  preamble?: LegalBlock[];
  sections: LegalSection[];
}

export interface MarketingContent {
  /**
   * Titles and meta descriptions, held with the copy rather than hardcoded in
   * `page.tsx`. Two reasons: they must exist in every locale (an Arabic page
   * with an English title is an Arabic page nobody clicks), and they are the
   * copy most worth iterating on — which means the content editor has to reach
   * them.
   *
   * Titles are used ABSOLUTE (the root layout's `%s · YallahSell` template is
   * bypassed): a Latin brand suffix appended to an Arabic title reads as
   * corrupted text, so each locale spells its own suffix out.
   */
  seo: Record<SeoKey, SeoEntry>;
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
  /** The home page's post-hero section — see `HomeServiceCard`. */
  homeServices: {
    title: string;
    subtitle: string;
    cards: HomeServiceCard[];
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
   * Legal pages — Privacy Policy, Terms & Conditions, Return & Refund Policy.
   *
   * The full clause bodies live here as STRUCTURED BLOCKS (not prose strings)
   * so one data source drives three things without drift: the public
   * `/privacy` `/terms` `/refund` pages, the scroll-gated consent modal on
   * `/register`, and the `/llms.txt` index. Every doc exists in both locales.
   */
  legal: {
    /** "Effective date" row label. */
    effectiveLabel: string;
    /** "Applies to" row label. */
    appliesToLabel: string;
    /** Heading above the "questions about this document" contact block. */
    contactLabel: string;
    /** Consent modal: hint shown while the acknowledge button is disabled. */
    scrollHint: string;
    /** Consent modal: label of the button enabled once scrolled to the end. */
    acknowledge: string;
    docs: Record<LegalDocKey, LegalDoc>;
  };
  servicePage: {
    kicker: string;
    ctaTitle: string;
    ctaButton: string;
    otherServices: string;
  };
  /**
   * `/services` hub. Deliberately NOT a rerun of the home page's services
   * section: that one is a teaser inside a longer page, this one is the
   * topical landing page for "what does YallahSell actually do", and duplicate
   * copy across the two would leave search engines picking between them.
   */
  servicesPage: {
    kicker: string;
    title: string;
    intro: string;
    howTitle: string;
    howSteps: { title: string; body: string }[];
    coverageTitle: string;
    coverageBody: string;
    ctaTitle: string;
    ctaBody: string;
    ctaButton: string;
  };
  servicePages: Record<ServiceSlug, ServicePageContent>;
}

const en: MarketingContent = enContent as MarketingContent;

const ar: MarketingContent = arContent as MarketingContent;

export const MARKETING: Record<Locale, MarketingContent> = { en, ar };
