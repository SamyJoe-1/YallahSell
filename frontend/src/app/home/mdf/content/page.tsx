import type { Metadata } from "next";
import { ContentEditor } from "./ContentEditor";
import { EDITABLE_LOCALES, getContent } from "@/lib/marketing/content-store";
import type { MarketingContent } from "@/lib/marketing/content";

/**
 * Temporary, unauthenticated content editor for the PUBLIC marketing pages.
 *
 * Intended to be deleted once the real permission-gated editor exists. It is
 * kept out of search results (noindex here + a Disallow in app/robots.ts), and
 * the passphrase is verified server-side in ./actions.ts — never in the client
 * bundle.
 */

export const metadata: Metadata = {
  title: "Content editor",
  robots: { index: false, follow: false, nocache: true },
};

/** Always reflect what is on disk right now, never a cached snapshot. */
export const dynamic = "force-dynamic";

export default async function ContentEditorPage() {
  const entries = await Promise.all(
    EDITABLE_LOCALES.map(async (l) => [l, await getContent(l)] as const),
  );
  const initial = Object.fromEntries(entries) as Record<string, MarketingContent>;

  return <ContentEditor initial={initial} />;
}
