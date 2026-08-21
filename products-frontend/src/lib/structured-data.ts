import { SITE } from "@/lib/site";
import { absoluteUrl, type UrlLocale } from "@/lib/routes";

/**
 * Structured data for the storefront.
 *
 * The publisher of this catalog is the SAME legal entity as the marketing site,
 * so the organisation `@id` deliberately points at the apex domain
 * (`SITE.mainUrl`), not at this subdomain. Minting a second organisation node
 * here would split one company into two weaker entities across two properties —
 * the exact failure the `@id` graph exists to prevent.
 *
 * `<` is escaped so a `</script>` inside a product title (a real risk: titles
 * come from the catalog database) cannot close the tag it is embedded in.
 */

export const ORG_ID = `${SITE.mainUrl}/#organization`;
export const orgRef = { "@id": ORG_ID } as const;

export function serializeJsonLd(nodes: unknown[]): string {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@graph": nodes,
  }).replace(/</g, "\u003c");
}

export interface Crumb {
  name: string;
  /** Path on THIS property, leading slash included. */
  path: string;
}

/**
 * Breadcrumbs, always rooted at the storefront home.
 *
 * A trail that skips the root is the most common reason this markup is silently
 * discarded, so the root entry is prepended here rather than at each call site.
 */
const ROOT_CRUMB: Record<UrlLocale, string> = { en: "Products", ar: "المنتجات" };

export function breadcrumbNode(crumbs: Crumb[], locale: UrlLocale = "en") {
  const trail: Crumb[] = [{ name: ROOT_CRUMB[locale], path: "/" }, ...crumbs];
  const last = crumbs[crumbs.length - 1]?.path ?? "/";
  return {
    "@type": "BreadcrumbList",
    "@id": `${absoluteUrl(last, locale)}#breadcrumb`,
    itemListElement: trail.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.name,
      // Crumb links stay inside the reader's locale — an Arabic trail pointing
      // at English URLs advertises a path the visitor cannot follow.
      item: absoluteUrl(c.path, locale),
    })),
  };
}

/**
 * A facet landing page as a `CollectionPage` + `ItemList`.
 *
 * The list carries only the URLs, not the full product objects: repeating every
 * card's price and image here would double the page weight to restate markup
 * the product pages already own, and `ItemList` of URLs is the form Google
 * documents for category pages.
 */
export function collectionPageNode(opts: {
  /** Canonical, English-form path. The locale prefix is applied here. */
  path: string;
  name: string;
  description: string;
  itemUrls: string[];
  locale?: UrlLocale;
}) {
  const locale = opts.locale ?? "en";
  const url = absoluteUrl(opts.path, locale);
  return [
    {
      "@type": "CollectionPage",
      "@id": `${url}#webpage`,
      url,
      name: opts.name,
      description: opts.description,
      isPartOf: { "@id": `${SITE.url}/#website` },
      breadcrumb: { "@id": `${url}#breadcrumb` },
      publisher: orgRef,
      inLanguage: locale,
    },
    {
      "@type": "ItemList",
      "@id": `${url}#list`,
      numberOfItems: opts.itemUrls.length,
      itemListElement: opts.itemUrls.map((u, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: u,
      })),
    },
  ];
}

export function websiteNode() {
  return {
    "@type": "WebSite",
    "@id": `${SITE.url}/#website`,
    name: SITE.name,
    url: SITE.url,
    publisher: orgRef,
    inLanguage: ["en", "ar", "ru"],
  };
}
