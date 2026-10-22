import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StoreHub } from "@/components/store-hub/StoreHub";

export const metadata: Metadata = { title: "Merchant store" };

/** Stores → one merchant's store: the same hub the merchant sees as "My store". */
export default async function StaffStorePage({
  params,
  searchParams,
}: {
  params: Promise<{ merchantId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { merchantId } = await params;
  if (!/^\d+$/.test(merchantId)) notFound();
  const sp = await searchParams;
  return (
    <StoreHub
      merchantId={merchantId}
      backHref="/stores"
      initialTab={typeof sp.tab === "string" ? sp.tab : undefined}
      initialSub={typeof sp.sub === "string" ? sp.sub : undefined}
    />
  );
}
