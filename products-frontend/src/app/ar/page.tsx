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

export default async function ArabicHomePage() {
  return <HomePageBody locale="ar" />;
}
