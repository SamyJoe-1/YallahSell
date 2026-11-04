import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchStore } from "@/lib/store";
import { storeCopy } from "@/lib/store.copy";
import { CheckoutView } from "@/components/store/StorePageClient";
import { CheckoutSteps } from "@/components/store/CheckoutSteps";

/**
 * `/s/[store]/checkout` — cash-on-delivery checkout for the whole cart.
 * Prices on screen are a preview; the server re-prices every line.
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
    title: { absolute: store ? `${storeCopy(store.locale).checkout} | ${store.name}` : "Store" },
    robots: { index: false, follow: false },
  };
}

export default async function StoreCheckout({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await fetchStore(slug);
  if (!store) notFound();
  // 104 — landing-page mode has no cart: each product is ordered on its own page.
  if (store.landingMode) notFound();
  const copy = storeCopy(store.locale);
  return (
    <>
      <CheckoutSteps copy={copy} step={1} store={store.base} />
      <div className="st-wrap st-section">
        {/* "Free" shows only when every product on the store ships free —
            otherwise the fee is confirmed on the call, never guessed here. */}
        <CheckoutView freeShipping={store.products.every((p) => p.freeShipping)} />
      </div>
    </>
  );
}
