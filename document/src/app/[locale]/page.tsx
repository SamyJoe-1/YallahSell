import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Article } from "@/components/doc/Article";
import { stripMarkup } from "@/components/doc/RichText";
import { getPage } from "@/content/registry";
import type { Locale } from "@/content/types";
import { isLocale } from "@/lib/locale";

/** The overview — the one page whose slug is the empty string. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: raw } = await params;
  if (!isLocale(raw)) return {};
  const page = getPage("");
  if (!page) return {};
  const locale: Locale = raw;
  return {
    title: page.title[locale],
    description: stripMarkup(page.summary[locale]),
    alternates: {
      canonical: `/${locale}`,
      languages: { en: "/en", ar: "/ar", "x-default": "/en" },
    },
  };
}

export default async function OverviewRoute({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  if (!isLocale(raw)) notFound();
  const page = getPage("");
  if (!page) notFound();
  return <Article page={page} locale={raw} />;
}
