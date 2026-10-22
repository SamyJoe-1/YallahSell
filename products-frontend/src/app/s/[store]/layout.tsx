import { notFound } from "next/navigation";
import { fetchStore } from "@/lib/store";
import { StoreFrame } from "@/components/store/StoreFrame";

/**
 * Every page of a merchant store shares this shell: announcement bar, header,
 * cart drawer, footer, mobile tab bar — under the merchant's brand, never ours
 * (`ShellGate` hides the platform chrome on `/s/*`). The frame itself lives in
 * `StoreFrame`, shared with the dashboard editor's live preview.
 *
 * The store document is fetched here AND in each page; Next dedupes the two
 * identical cached fetches into one request per render.
 */
export default async function StoreShell({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ store: string }>;
}) {
  const { store: slug } = await params;
  const store = await fetchStore(slug);
  if (!store) notFound();
  return <StoreFrame store={store}>{children}</StoreFrame>;
}
