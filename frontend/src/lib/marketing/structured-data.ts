import type { Locale } from "@/lib/i18n";
import { SITE, SOCIAL_LINKS, SERVICE_SLUGS } from "@/lib/marketing/content";
import { MARKETING } from "@/lib/marketing/content-data";
import { absoluteUrl } from "@/lib/marketing/routes";

/**
 * Structured data for the public site.
 *
 * ── Why one module instead of a JSON blob per page ──────────────────────────
 * Every page used to inline its own `Organization` object. Five copies of the
 * same entity meant five chances to disagree about the company's own name,
 * address and social profiles — and search engines and LLMs resolve entities by
 * matching those fields, so a drifted copy does not just add noise, it splits
 * one entity into two weaker ones.
 *
 * Here the organisation is declared ONCE with a stable `@id`, and every page
 * REFERENCES it (`{ "@id": ORG_ID }`) rather than restating it. That is what
 * turns a pile of disconnected snippets into a graph: the FAQ, the services and
 * the product catalog all resolve back to the same publisher node.
 *
 * ── Why `@graph` ────────────────────────────────────────────────────────────
 * A single `<script>` carrying an array of nodes under one `@context`. Same
 * information as N separate script tags, minus the repeated context, and it is
 * the form that makes cross-references between nodes unambiguous.
 */

export const ORG_ID = `${SITE.url}/#organization`;
export const WEBSITE_ID = `${SITE.url}/#website`;

/**
 * The one phone number we can actually stand behind.
 *
 * `SITE.phone` is still the placeholder the design shipped with (+966 50 123
 * 4567). A fake number in `Organization.telephone` is worse than no number:
 * NAP consistency is a ranking input for local search, and publishing a
 * contact point that does not answer is exactly the mismatch that costs trust.
 * So the schema carries the WhatsApp line, which is real and is the number both
 * properties already display. Swap this back to `SITE.phone` the moment a real
 * landline exists — see the TODO in `content.ts`.
 */
const REAL_PHONE = "+966570473343";

/** `<` must never survive into the page: a `</script>` inside any value —
 *  today static, tomorrow from the content editor — would close the tag. */
export function serializeJsonLd(nodes: unknown[]): string {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@graph": nodes,
  }).replace(/</g, "\u003c");
}

/** Reference to the organisation node, for use inside any other node. */
export const orgRef = { "@id": ORG_ID } as const;

/**
 * ONE organisation node, whatever the page's language.
 *
 * The `@id` never varies by locale: an Arabic page and an English page describe
 * the SAME company, and minting `#organization-ar` would split one entity into
 * two half-strength ones. Only the human-readable `description` follows the
 * page — that is the field a reader (or an LLM quoting it) actually sees.
 */
export function organizationNode(locale: Locale = "en") {
  return {
    "@type": "Organization",
    "@id": ORG_ID,
    name: SITE.name,
    url: SITE.url,
    email: SITE.email,
    telephone: REAL_PHONE,
    description: MARKETING[locale].footer.about,
    logo: {
      "@type": "ImageObject",
      url: `${SITE.url}/brand/logo-icon.png`,
    },
    image: `${SITE.url}/opengraph-image`,
    address: {
      "@type": "PostalAddress",
      addressLocality: "Riyadh",
      addressRegion: "Riyadh Province",
      addressCountry: "SA",
    },
    areaServed: ["SA", "AE", "KW", "QA", "BH", "OM"].map((c) => ({
      "@type": "Country",
      identifier: c,
    })),
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      telephone: REAL_PHONE,
      email: SITE.email,
      availableLanguage: ["ar", "en"],
      areaServed: ["SA", "AE", "KW", "QA", "BH", "OM"],
    },
    // Every profile we control. `sameAs` is the primary way an engine confirms
    // that "YallahSell" the string refers to THIS company and not a similarly
    // named one — the more corroborating profiles, the stronger the resolution.
    sameAs: SOCIAL_LINKS.filter((l) => l.id !== "whatsapp").map((l) => l.href),
  };
}

export function websiteNode() {
  return {
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    name: SITE.name,
    url: SITE.url,
    publisher: orgRef,
    inLanguage: ["en", "ar"],
  };
}

export interface Crumb {
  name: string;
  path: string;
}

/**
 * Breadcrumbs. The home entry is prepended here rather than at every call site,
 * because a breadcrumb trail that does not start at the root is the single
 * most common way this markup gets silently dropped.
 */
export function breadcrumbNode(crumbs: Crumb[], locale: Locale = "en") {
  const trail: Crumb[] = [{ name: SITE.name, path: "/" }, ...crumbs];
  const last = crumbs[crumbs.length - 1]?.path ?? "/";
  return {
    "@type": "BreadcrumbList",
    "@id": `${absoluteUrl(last, locale)}#breadcrumb`,
    itemListElement: trail.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.name,
      // Crumb links stay INSIDE the reader's locale. An Arabic breadcrumb
      // pointing at English URLs would advertise a trail the visitor cannot
      // follow without changing language.
      item: absoluteUrl(c.path, locale),
    })),
  };
}

/** A page node that ties the URL to the site and its breadcrumb trail. */
export function webPageNode(opts: {
  type?: "WebPage" | "AboutPage" | "ContactPage" | "FAQPage" | "CollectionPage";
  /** Canonical, English-form path. The locale prefix is applied here. */
  path: string;
  name: string;
  description: string;
  hasBreadcrumb?: boolean;
  locale?: Locale;
}) {
  const locale = opts.locale ?? "en";
  const url = absoluteUrl(opts.path, locale);
  return {
    "@type": opts.type ?? "WebPage",
    // Per-URL, so the English and Arabic pages are distinct documents that both
    // belong to the same site and describe the same organisation.
    "@id": `${url}#webpage`,
    url,
    name: opts.name,
    description: opts.description,
    isPartOf: { "@id": WEBSITE_ID },
    about: orgRef,
    inLanguage: locale,
    ...(opts.hasBreadcrumb
      ? { breadcrumb: { "@id": `${url}#breadcrumb` } }
      : {}),
  };
}

/** The six services as an ItemList — the shape AI engines extract for
 *  "what does X offer" and comparison queries. */
export function serviceListNode(locale: Locale = "en") {
  const pages = MARKETING[locale].servicePages;
  return {
    "@type": "ItemList",
    "@id": `${absoluteUrl("/services", locale)}#list`,
    name: `${SITE.name} services`,
    numberOfItems: SERVICE_SLUGS.length,
    itemListElement: SERVICE_SLUGS.map((slug, i) => ({
      "@type": "ListItem",
      position: i + 1,
      item: {
        "@type": "Service",
        // The service ENTITY is one thing with one id, described here in the
        // page's language — same rule as the organisation node above.
        "@id": `${SITE.url}/services/${slug}#service`,
        name: pages[slug].name,
        description: pages[slug].intro,
        url: absoluteUrl(`/services/${slug}`, locale),
        provider: orgRef,
        areaServed: ["SA", "AE", "KW", "QA", "BH", "OM"],
      },
    })),
  };
}
