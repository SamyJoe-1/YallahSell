import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchStore, storeCanonical } from "@/lib/store";
import { fill, storeCopy } from "@/lib/store.copy";

/**
 * 103 — `/s/[store]/privacy`. Every store collects strangers' names, phones
 * and addresses, so every store publishes what it does with them. Statically
 * rendered from the cached store payload; no new data, no API call of its own.
 *
 * In the STORE's name (never the platform's — see order-received/page.tsx for
 * why the platform stays out of a merchant's customer-facing pages).
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ store: string }>;
}): Promise<Metadata> {
  const { store: slug } = await params;
  const store = await fetchStore(slug);
  if (!store) return { title: "Store" };
  const copy = storeCopy(store.locale);
  return {
    title: { absolute: `${copy.privacyTitle} | ${store.name}` },
    alternates: { canonical: storeCanonical(store, "/privacy") },
  };
}

export default async function StorePrivacy({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await fetchStore(slug);
  if (!store) notFound();
  const copy = storeCopy(store.locale);
  return (
    <div className="st-wrap st-section" style={{ maxWidth: 760 }}>
      <h1>{copy.privacyTitle}</h1>
      {copy.privacyBody.map((p, i) => (
        <p key={i}>{fill(p, { store: store.name })}</p>
      ))}
    </div>
  );
}
