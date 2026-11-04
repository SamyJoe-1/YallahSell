import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchStore } from "@/lib/store";
import { storeCopy } from "@/lib/store.copy";
import { ReportStoreForm } from "@/components/store/ReportStoreForm";

/**
 * 103 — `/s/[store]/report`: "Report this store". Goes to staff triage on the
 * dashboard's /stores page. noindex — it is a form, not content.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ store: string }>;
}): Promise<Metadata> {
  const { store: slug } = await params;
  const store = await fetchStore(slug);
  return {
    title: { absolute: store ? `${storeCopy(store.locale).reportTitle} | ${store.name}` : "Store" },
    robots: { index: false, follow: false },
  };
}

export default async function StoreReport({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await fetchStore(slug);
  if (!store) notFound();
  const copy = storeCopy(store.locale);
  return (
    <div className="st-wrap st-section" style={{ maxWidth: 640 }}>
      <h1>{copy.reportTitle}</h1>
      <p>{copy.reportIntro}</p>
      <ReportStoreForm storeSlug={store.slug} locale={store.locale} copy={copy} />
    </div>
  );
}
