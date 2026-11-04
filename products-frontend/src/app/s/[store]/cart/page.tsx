import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchStore } from "@/lib/store";
import { storeCopy } from "@/lib/store.copy";
import { CartView } from "@/components/store/StorePageClient";
import { CheckoutSteps } from "@/components/store/CheckoutSteps";

/**
 * `/s/[store]/cart` — the cart lives in the browser; this page renders it.
 *
 * `absolute` title: without it the root layout's catalogue title would put OUR
 * platform's name on the merchant's checkout — and tell his customer who he
 * sources through.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ store: string }>;
}): Promise<Metadata> {
  const { store: slug } = await params;
  const store = await fetchStore(slug);
  return {
    title: { absolute: store ? `${storeCopy(store.locale).yourCart} | ${store.name}` : "Store" },
    robots: { index: false, follow: false },
  };
}

export default async function StoreCart({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await fetchStore(slug);
  if (!store) notFound();
  // 104 — landing-page mode has no cart: each product is ordered on its own page.
  if (store.landingMode) notFound();
  const copy = storeCopy(store.locale);
  return (
    <>
      <CheckoutSteps copy={copy} step={0} store={store.base} />
      <div className="st-wrap st-section">
        <CartView />
      </div>
    </>
  );
}
