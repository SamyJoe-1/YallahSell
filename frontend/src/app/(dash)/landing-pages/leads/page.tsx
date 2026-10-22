import type { Metadata } from "next";
import { LandingLeadsTable } from "@/components/landing/LandingLeadsTable";

export const metadata: Metadata = { title: "Abandoned checkouts" };

/**
 * Stores → Landing Pages → Abandoned checkouts (083).
 *
 * A server shell only to read `?landingPageId=` (the list's per-page link)
 * without a client `useSearchParams` Suspense boundary.
 */
export default async function LandingLeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const pageId = typeof sp.landingPageId === "string" ? sp.landingPageId : undefined;
  return <LandingLeadsTable landingPageId={pageId} />;
}
