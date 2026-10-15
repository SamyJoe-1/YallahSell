import { getCategories, getSitemap } from "@/lib/api";
import { categoryPath, localePath, postPath, type Locale } from "@/lib/i18n";
import { abs } from "@/lib/seo";

export const revalidate = 3600;
// Rendered on first request, then cached (ISR) like the pages.
export function generateStaticParams() {
  return [];
}

const url = (loc: string, alts: Array<{ hreflang: string; href: string }>, lastmod?: string) =>
  `<url><loc>${loc}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}${alts
    .map((a) => `<xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${a.href}"/>`)
    .join("")}</url>`;

const wrap = (inner: string) =>
  new Response(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${inner}</urlset>`,
    { headers: { "content-type": "application/xml; charset=utf-8" } },
  );

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const file = (await params).file.replace(/\.xml$/, "");
  if (file === "categories") {
    const cats = await getCategories("en");
    const both = (path: (l: Locale) => string) => [
      { hreflang: "en", href: abs(path("en")) },
      { hreflang: "ar", href: abs(path("ar")) },
      { hreflang: "x-default", href: abs(path("en")) },
    ];
    const home = (l: Locale) => localePath(l, "/");
    return wrap(
      [
        url(abs(home("en")), both(home)),
        url(abs(home("ar")), both(home)),
        ...cats.flatMap((c) => {
          const p = (l: Locale) => categoryPath(l, c.slug);
          return [url(abs(p("en")), both(p)), url(abs(p("ar")), both(p))];
        }),
      ].join(""),
    );
  }
  const m = /^posts-(\d{1,4})$/.exec(file);
  if (!m) return new Response("Not found", { status: 404 });
  const { entries } = await getSitemap(Number(m[1]));
  return wrap(
    entries
      .map((e) => {
        const alts: Array<{ hreflang: string; href: string }> = e.alternates.map((a) => ({ hreflang: a.locale as string, href: abs(postPath(a.locale, a.slug)) }));
        const def = e.alternates.find((a) => a.locale === "en") ?? e.alternates[0];
        if (def) alts.push({ hreflang: "x-default", href: abs(postPath(def.locale, def.slug)) });
        return url(abs(postPath(e.locale, e.slug)), alts, e.updatedAt.slice(0, 10));
      })
      .join(""),
  );
}
