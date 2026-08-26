import type { Metadata } from "next";
import { fetchHome } from "@/lib/catalog";
import { HomeView } from "@/components/home/HomeView";
import { alternatesFor, type UrlLocale } from "@/lib/routes";
import { OG_IMAGE } from "@/lib/og-meta";
import { breadcrumbNode, serializeJsonLd, websiteNode } from "@/lib/structured-data";

/**
 * Shared implementation behind `/` and `/ar`.
 *
 * The locale is a parameter, not a hardcoded `"en"`: the storefront's copy AND
 * its catalog documents are both translated at the API, so an Arabic route that
 * fetched English documents would render Arabic chrome around English product
 * titles — broken to a reader, duplicate content to a crawler.
 */

/** Written per locale, not translated — see the note in `FacetLanding`. */
const TITLE: Record<UrlLocale, string> = {
  en: "YallahSell Products — Winning Products for Dropshipping & Sourcing",
  ar: "منتجات يلا سيل — منتجات رابحة للدروبشيبينغ والتوريد",
};

const DESCRIPTION: Record<UrlLocale, string> = {
  en: "Browse the live YallahSell catalog: top-selling and limited products across countries, categories and curated collections — sourced, verified and ready to ship COD.",
  ar: "تصفّح كتالوج يلا سيل المباشر: الأكثر مبيعاً والمنتجات المحدودة عبر الدول والفئات والمجموعات المختارة — موردة ومفحوصة وجاهزة للشحن بالدفع عند الاستلام.",
};

export function homeMetadata(locale: UrlLocale): Metadata {
  const title = TITLE[locale];
  const description = DESCRIPTION[locale];
  return {
    title: { absolute: title },
    description,
    alternates: alternatesFor("/", locale),
    openGraph: { ...OG_IMAGE, type: "website", title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

export async function HomePageBody({ locale }: { locale: UrlLocale }) {
  const { data, error } = await fetchHome(locale);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd([websiteNode(), breadcrumbNode([], locale)]),
        }}
      />
      <HomeView initial={data} error={error} />
    </>
  );
}
