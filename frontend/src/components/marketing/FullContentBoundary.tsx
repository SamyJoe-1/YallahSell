import { MarketingContentProvider } from "@/lib/marketing/content-context";
import { getRenderedContent } from "@/lib/marketing/content-store";

/**
 * Re-supplies the FULL marketing copy (including `legal`) beneath the slim
 * content the shared layout provides. Wrap any page whose client components
 * read keys the layout strips — today only the legal documents.
 */
export async function FullContentBoundary({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <MarketingContentProvider content={await getRenderedContent()}>
      {children}
    </MarketingContentProvider>
  );
}
