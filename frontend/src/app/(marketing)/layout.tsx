import { MetaPixel } from "@/components/analytics/MetaPixel";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import { MarketingContentProvider } from "@/lib/marketing/content-context";
import { getSlimContent } from "@/lib/marketing/content-store";

/**
 * Resolves the public copy on the server (bundled defaults + runtime overrides)
 * and hands it to the client tree, so an edit saved through the content editor
 * takes effect on revalidation instead of requiring a rebuild.
 */
export default async function MarketingLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const content = await getSlimContent();

  return (
    <>
      {/* Scroll-reveal needs JS to un-hide content; without it, show everything. */}
      <noscript>
        <style>{`.mk-reveal{opacity:1;transform:none}`}</style>
      </noscript>
      <MarketingContentProvider content={content}>
        <MarketingShell>{children}</MarketingShell>
      </MarketingContentProvider>
      <MetaPixel />
    </>
  );
}
