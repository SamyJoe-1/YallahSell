import type { Metadata } from "next";
import { HomePageBody, homeMetadata } from "@/components/home/HomePageBody";

/**
 * Arabic storefront home, at `/ar`.
 *
 * Same body, same fetch, different locale — see `HomePageBody` for why the
 * locale is threaded to the API rather than applied only in the browser.
 */
export const metadata: Metadata = homeMetadata("ar");

export const revalidate = 3600;

// Not prerendered at build time: no backend is reachable inside `docker build`,
// so a baked copy would capture a failed catalog fetch. See app/page.tsx for
// the full account. fetchCache keeps the fetch-level caching force-dynamic
// would otherwise disable.
export const dynamic = "force-dynamic";
export const fetchCache = "default-cache";


export default async function ArabicHomePage() {
  return <HomePageBody locale="ar" />;
}
