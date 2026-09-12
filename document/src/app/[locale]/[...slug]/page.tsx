import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Article } from "@/components/doc/Article";
import { stripMarkup } from "@/components/doc/RichText";
import { allPages, getPage } from "@/content/registry";
import type { Locale } from "@/content/types";
import { LOCALES, isLocale } from "@/lib/locale";

type Params = { locale: string; slug: string[] };

/**
 * Every page, in both languages, generated at build time. There is no data
 * source to be slow or unavailable at request time, so there is no reason for
 * any of this to be dynamic.
 */
export async function generateStaticParams() {
  return LOCALES.flatMap((locale) =>
    allPages()
      .filter((page) => page.slug !== "")
      .map((page) => ({ locale, slug: page.slug.split("/") })),
  );
}

/** Nothing outside `generateStaticParams` exists — a stray URL is a 404, not a
 *  server render of an empty page. */
export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { locale: raw, slug } = await params;
  if (!isLocale(raw)) return {};
  const page = getPage(slug.join("/"));
  if (!page) return {};
  const locale: Locale = raw;
  const path = `/${locale}/${page.slug}`;

  return {
    title: page.title[locale],
    description: stripMarkup(page.summary[locale]),
    alternates: {
      canonical: path,
      // Both languages declare each other, plus an x-default pointing at
      // English. Without these the two versions compete for the same query and
      // a search engine picks one of them for every reader.
      languages: {
        en: `/en/${page.slug}`,
        ar: `/ar/${page.slug}`,
        "x-default": `/en/${page.slug}`,
      },
    },
    openGraph: {
      type: "article",
      title: page.title[locale],
      description: stripMarkup(page.summary[locale]),
      url: path,
      locale: locale === "ar" ? "ar_AR" : "en_US",
    },
  };
}

export default async function DocPageRoute({ params }: { params: Promise<Params> }) {
  const { locale: raw, slug } = await params;
  if (!isLocale(raw)) notFound();
  const page = getPage(slug.join("/"));
  if (!page) notFound();
  return <Article page={page} locale={raw} />;
}
