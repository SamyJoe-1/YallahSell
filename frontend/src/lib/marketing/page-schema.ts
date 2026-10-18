import type { Locale } from "@/lib/i18n";
import { SITE, type ServiceSlug } from "@/lib/marketing/content";
import { MARKETING } from "@/lib/marketing/content-data";
import { absoluteUrl } from "@/lib/marketing/routes";
import {
  breadcrumbNode,
  ORG_ID,
  orgRef,
  organizationNode,
  serializeJsonLd,
  serviceListNode,
  webPageNode,
  websiteNode,
} from "@/lib/marketing/structured-data";

/**
 * The `@graph` for each public page, in either locale.
 *
 * Lives beside the content rather than inside `page.tsx` because every page now
 * has TWO route files — one per locale — and a graph built inline would be
 * written twice and diverge the first time either is edited.
 *
 * Every builder emits `Organization` + `WebSite` before its page-specific
 * nodes: those two carry the `@id`s the rest of the graph references, and a
 * reference to a node that is not in the document is a reference an engine
 * cannot resolve.
 */

export function homeJsonLd(locale: Locale): string {
  const c = MARKETING[locale];
  return serializeJsonLd([
    organizationNode(locale),
    websiteNode(),
    webPageNode({
      path: "/",
      locale,
      name: `${c.hero.title} ${c.hero.titleAccent}`,
      description: c.hero.subtitle,
    }),
    serviceListNode(locale),
  ]);
}

export function servicesJsonLd(locale: Locale): string {
  const s = MARKETING[locale].servicesPage;
  return serializeJsonLd([
    organizationNode(locale),
    websiteNode(),
    webPageNode({
      type: "CollectionPage",
      path: "/services",
      locale,
      name: s.title,
      description: s.intro,
      hasBreadcrumb: true,
    }),
    breadcrumbNode([{ name: s.kicker, path: "/services" }], locale),
    serviceListNode(locale),
  ]);
}

export function serviceJsonLd(slug: ServiceSlug, locale: Locale): string {
  const c = MARKETING[locale];
  const page = c.servicePages[slug];
  const path = `/services/${slug}`;

  return serializeJsonLd([
    organizationNode(locale),
    websiteNode(),
    webPageNode({
      path,
      locale,
      name: page.headline,
      description: page.intro,
      hasBreadcrumb: true,
    }),
    breadcrumbNode(
      [
        { name: c.servicesPage.kicker, path: "/services" },
        { name: page.name, path },
      ],
      locale,
    ),
    {
      "@type": "Service",
      "@id": `${SITE.url}${path}#service`,
      name: page.name,
      description: page.intro,
      url: absoluteUrl(path, locale),
      serviceType: page.name,
      provider: orgRef,
      areaServed: ["SA", "AE", "KW", "QA", "BH", "OM"].map((code) => ({
        "@type": "Country",
        identifier: code,
      })),
      hasOfferCatalog: {
        "@type": "OfferCatalog",
        name: page.name,
        itemListElement: page.features.map((f, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: f.title,
          description: f.body,
        })),
      },
    },
  ]);
}

export function aboutJsonLd(locale: Locale): string {
  const a = MARKETING[locale].aboutPage;
  return serializeJsonLd([
    organizationNode(locale),
    websiteNode(),
    {
      ...webPageNode({
        type: "AboutPage",
        path: "/about",
        locale,
        name: a.title,
        description: a.intro,
        hasBreadcrumb: true,
      }),
      mainEntity: { "@id": ORG_ID },
    },
    breadcrumbNode([{ name: a.title, path: "/about" }], locale),
  ]);
}

/**
 * FAQ. This is the canonical home for `FAQPage` markup — the same Q&A renders
 * on the home page, which deliberately does not emit it, because two URLs
 * claiming one FAQ rich result compete and only one wins.
 *
 * Each `Question` carries `inLanguage`, so the Arabic and English answer sets
 * are not read as duplicates of one another.
 */
export function faqJsonLd(locale: Locale): string {
  const c = MARKETING[locale];
  return serializeJsonLd([
    organizationNode(locale),
    websiteNode(),
    {
      ...webPageNode({
        type: "FAQPage",
        path: "/faq",
        locale,
        name: c.faqPage.kicker,
        description: c.faqPage.intro,
        hasBreadcrumb: true,
      }),
      publisher: orgRef,
      mainEntity: c.faq.items.map((item) => ({
        "@type": "Question",
        name: item.q,
        inLanguage: locale,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    },
    breadcrumbNode([{ name: c.faqPage.kicker, path: "/faq" }], locale),
  ]);
}

export function contactJsonLd(locale: Locale): string {
  const p = MARKETING[locale].contactPage;
  return serializeJsonLd([
    organizationNode(locale),
    websiteNode(),
    webPageNode({
      type: "ContactPage",
      path: "/contact",
      locale,
      name: p.title,
      description: p.intro,
      hasBreadcrumb: true,
    }),
    breadcrumbNode([{ name: p.title, path: "/contact" }], locale),
  ]);
}
