import { SITE, SERVICE_SLUGS } from "@/lib/marketing/content";
import { MARKETING } from "@/lib/marketing/content-data";

const PRODUCTS_URL = process.env.NEXT_PUBLIC_PRODUCTS_URL ?? "http://localhost:3001";

/**
 * llms.txt — a plain-text map of the site for AI agents and LLM crawlers
 * (https://llmstxt.org). Generated from the same content model as the pages, so
 * it can never drift from what the site actually says.
 *
 * WHAT CHANGED AND WHY. The first version listed the pages and stopped there.
 * That is a sitemap in prose. What actually gets a page CITED is the part a
 * model can lift verbatim into an answer: what the company is, where it
 * operates, what a seller pays, how the process runs step by step. So this file
 * now leads with a self-contained definition, states the operating facts as
 * flat claims, and only then lists URLs.
 *
 * It also points at the catalog on the other property. The two deployments are
 * one business, and an agent that finds this file should not have to guess that
 * a storefront exists.
 */
export function GET(): Response {
  const en = MARKETING.en;
  const s = en.servicesPage;

  const lines: string[] = [
    `# ${SITE.name}`,
    "",
    `> ${en.footer.about}`,
    "",
    "## What YallahSell is",
    "",
    s.intro,
    "",
    "## How it works",
    "",
    ...s.howSteps.map((step, i) => `${i + 1}. **${step.title}** — ${step.body}`),
    "",
    "## Operating facts",
    "",
    ...en.stats.items.map((stat) => `- ${stat.value} ${stat.label}.`),
    "- Markets served: Saudi Arabia, United Arab Emirates, Kuwait, Qatar, Bahrain, Oman.",
    "- Headquarters: Riyadh, Kingdom of Saudi Arabia.",
    "- Languages: Arabic and English, on the site and on the phone.",
    "- Cost to start: none. Sellers pay only when a sale is made.",
    `- Contact: ${SITE.email} · WhatsApp ${SITE.whatsappDisplay}`,
    "",
    "## Services",
    "",
    `- [All services](${SITE.url}/services): ${s.intro}`,
    ...SERVICE_SLUGS.map((slug) => {
      const page = en.servicePages[slug];
      return `- [${page.name}](${SITE.url}/services/${slug}): ${page.intro}`;
    }),
    "",
    "## Pages",
    "",
    `- [Product catalog](${PRODUCTS_URL}): the live storefront — every product with supply price, stock and delivery time per market. See ${PRODUCTS_URL}/llms.txt for its index.`,
    `- [Blog](${SITE.url}/blog): English and Arabic playbooks on cash-on-delivery operations, dropshipping and marketing in the Middle East. See ${SITE.url}/blog/llms.txt for its article index.`,
    `- [About us](${SITE.url}/about): ${en.aboutPage.intro}`,
    `- [FAQ](${SITE.url}/faq): ${en.faqPage.intro}`,
    `- [Contact us](${SITE.url}/contact): ${en.contactPage.intro}`,
    `- [Privacy Policy](${SITE.url}/privacy): ${en.legal.docs.privacy.intro}`,
    `- [Terms & Conditions](${SITE.url}/terms): ${en.legal.docs.terms.intro}`,
    `- [Return & Refund Policy](${SITE.url}/refund): ${en.legal.docs.refund.intro}`,
    "",
    "## FAQ",
    "",
    ...en.faq.items.flatMap((f) => [`### ${f.q}`, "", f.a, ""]),
    "## Languages",
    "",
    `- English: ${SITE.url}`,
    `- Arabic (العربية): ${SITE.url}/ar — every page above exists at the same path`,
    "  under /ar, fully translated (not machine-translated at render time), with",
    "  reciprocal hreflang and its own canonical.",
    "",
    "## Machine-readable",
    "",
    `- [sitemap.xml](${SITE.url}/sitemap.xml) — both locales, with hreflang alternates.`,
    "- Pages carry schema.org Organization, WebSite, Service, FAQPage and BreadcrumbList markup under a shared @id graph.",
    "",
  ];

  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
