import type { Metadata } from "next";
import { fetchHome } from "@/lib/catalog";
import { HomeView } from "@/components/home/HomeView";

export const metadata: Metadata = {
  title: "ClickShare Products — Winning Products for Dropshipping & Sourcing",
  description:
    "Browse the live ClickShare catalog: top-selling and limited products across countries, categories and curated collections — sourced, verified and ready to ship COD.",
  alternates: { canonical: "/" },
};

// ISR: the page HTML re-renders at most once a minute; the API underneath is
// a warmed Redis document, so even a re-render costs one cache GET.
export const revalidate = 60;

export default async function HomePage() {
  // English is the crawl/SSR baseline; HomeView refetches per stored locale.
  const { data, error } = await fetchHome("en");
  return <HomeView initial={data} error={error} />;
}
