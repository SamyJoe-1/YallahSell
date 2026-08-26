import { SITE, MAIN_LINKS } from "@/lib/site";
import { fetchFacetsSafe } from "@/lib/catalog";
import { categoryPath, countryPath, collectionPath } from "@/lib/facets";

/**
 * llms.txt — a plain-text map of the catalog for AI agents and LLM crawlers
 * (https://llmstxt.org).
 *
 * WHY IT EARNS ITS PLACE HERE. The listing pages are React: the facet names, the
 * product counts and the market coverage are all reachable, but only by
 * rendering and walking a client tree. This file states the same facts in ~2KB
 * of text, which is what a model retrieving "dropshipping suppliers in Saudi
 * Arabia" can actually read in one hop. Google does not require it and does not
 * read it; ChatGPT, Claude and Perplexity do.
 *
 * NOT A SITEMAP. It carries the SHAPE of the catalog — what dimensions exist,
 * how many products sit behind each, who operates it — not every URL. sitemap.xml
 * is the exhaustive list, and duplicating it here would produce a file no model
 * would read to the end.
 *
 * Generated from the same API the pages use, so it cannot drift from them.
 */
export const revalidate = 3600;

// Not prerendered at build time: no backend is reachable inside `docker build`,
// so a baked copy would capture a failed catalog fetch. See app/page.tsx for
// the full account. fetchCache keeps the fetch-level caching force-dynamic
// would otherwise disable.
export const dynamic = "force-dynamic";
export const fetchCache = "default-cache";


export async function GET(): Promise<Response> {
  const { data, error } = await fetchFacetsSafe("en", "/llms.txt");

  const lines: string[] = [
    "# YallahSell Products",
    "",
    "> The live sourcing and dropshipping catalog operated by YallahSell, a Riyadh-based",
    "> e-commerce company. Every product listed here is sourced, stocked in one of 13",
    "> regional warehouses, and shipped cash-on-delivery across six Gulf markets:",
    "> Saudi Arabia, the United Arab Emirates, Kuwait, Qatar, Bahrain and Oman.",
    "",
    "## How the catalog works",
    "",
    "- Sellers browse products and resell them under their own price; YallahSell handles",
    "  sourcing, storage, packing, delivery, phone confirmation and COD collection.",
    "- Each product page shows the supply price, stock and delivery time PER COUNTRY,",
    "  because the same product carries a different landed cost in each market.",
    "- There is no minimum order and no inventory purchase: a seller pays only after a sale.",
    "",
    "## Key pages",
    "",
    `- [All products](${SITE.url}/all-products): the full catalog with filters for category, country, collection and price.`,
    `- [Dropshipping service](${MAIN_LINKS.dropshipping}): how the dropshipping model works end to end.`,
    `- [About YallahSell](${MAIN_LINKS.about}): the company operating this catalog.`,
    `- [Contact](${MAIN_LINKS.contact}): sales and support, Arabic and English.`,
    "",
  ];

  if (error) {
    // A catalog outage must not 500 this route: a short file is a degraded
    // answer, a 500 teaches every agent that fetches it to stop trying.
    lines.push("## Catalog", "", "- Catalog index temporarily unavailable.", "");
  } else {
    const { categories, countries, collections } = data;

    lines.push("## Categories", "");
    lines.push(
      ...categories.map(
        (c) =>
          `- [${c.name}](${SITE.url}${categoryPath(c)}): ${c.productsCount} products.`,
      ),
      "",
    );

    lines.push("## Markets", "");
    lines.push(
      ...countries.map(
        (c) =>
          `- [${c.name}](${SITE.url}${countryPath(c)}): ${c.productsCount} products available for cash-on-delivery fulfillment.`,
      ),
      "",
    );

    if (collections.length) {
      lines.push("## Collections", "");
      lines.push(
        ...collections.map(
          (c) =>
            `- [${c.name}](${SITE.url}${collectionPath(c)}): ${c.productsCount} hand-picked products.`,
        ),
        "",
      );
    }
  }

  lines.push(
    "## Languages",
    "",
    `- English: ${SITE.url}`,
    `- Arabic (العربية): ${SITE.url}/ar — the same catalog, with product titles,`,
    "  descriptions and category names served from the Arabic columns, not translated",
    "  client-side. Every page declares reciprocal hreflang.",
    "",
    "## Machine-readable",
    "",
    `- [sitemap.xml](${SITE.url}/sitemap.xml): every indexable URL, including all product pages.`,
    "- Product pages carry schema.org Product markup with per-country AggregateOffer.",
    "",
  );

  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
