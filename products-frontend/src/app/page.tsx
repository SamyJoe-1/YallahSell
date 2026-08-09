import type { Metadata } from "next";
import { fetchHome } from "@/lib/catalog";
import { HomeView } from "@/components/home/HomeView";

export const metadata: Metadata = {
  title: "YallaSell Products — Winning Products for Dropshipping & Sourcing",
  description:
    "Browse the live YallaSell catalog: top-selling and limited products across countries, categories and curated collections — sourced, verified and ready to ship COD.",
  alternates: { canonical: "/" },
};

// ISR ceiling, not the refresh mechanism. Admin writes push to
// /api/revalidate (see StorefrontPublisherService), which marks the `catalog`
// tag stale and regenerates this page in the background within seconds of a
// Save. This number is what happens if that push never arrives — it used to be
// 60s, which meant re-rendering the homepage 1,440 times a day for a catalog
// that changes a few dozen times a week.
export const revalidate = 3600;

export default async function HomePage() {
  // English is the crawl/SSR baseline; HomeView refetches per stored locale.
  const { data, error } = await fetchHome("en");
  return <HomeView initial={data} error={error} />;
}
