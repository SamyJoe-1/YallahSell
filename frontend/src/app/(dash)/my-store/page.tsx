import { StoreHub } from "@/components/store-hub/StoreHub";

/**
 * Stores → My Store. A server shell only to read `?tab=` / `?sub=` without a
 * client `useSearchParams` Suspense boundary; everything else is the hub.
 */
export default async function MyStorePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  return (
    <StoreHub
      initialTab={typeof sp.tab === "string" ? sp.tab : undefined}
      initialSub={typeof sp.sub === "string" ? sp.sub : undefined}
    />
  );
}
