import { MARKETING, SITE, SERVICE_SLUGS } from "@/lib/marketing/content";

/**
 * llms.txt — a plain-text map of the site for AI agents/LLM crawlers
 * (https://llmstxt.org). Generated from the same content model as the pages,
 * so it can never drift from what the site actually says.
 */
export function GET(): Response {
  const en = MARKETING.en;
  const lines = [
    `# ${SITE.name}`,
    "",
    `> ${en.footer.about}`,
    "",
    `${en.hero.title} ${en.hero.titleAccent} ${en.hero.subtitle}`,
    "",
    "## Services",
    "",
    ...SERVICE_SLUGS.map((slug) => {
      const s = en.servicePages[slug];
      return `- [${s.name}](${SITE.url}/services/${slug}): ${s.intro}`;
    }),
    "",
    "## Pages",
    "",
    `- [About us](${SITE.url}/about): ${en.aboutPage.intro}`,
    `- [FAQ](${SITE.url}/faq): ${en.faqPage.intro}`,
    `- [Contact us](${SITE.url}/contact): ${en.contactPage.intro}`,
    "",
    "## Facts",
    "",
    ...en.stats.items.map((s) => `- ${s.value} ${s.label}`),
    `- Coverage: Saudi Arabia, UAE, Kuwait, Qatar, Bahrain, Oman`,
    `- Headquarters: Riyadh, Kingdom of Saudi Arabia`,
    `- Contact: ${SITE.email}`,
    "",
    "## FAQ",
    "",
    ...en.faq.items.flatMap((f) => [`### ${f.q}`, "", f.a, ""]),
  ];

  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
