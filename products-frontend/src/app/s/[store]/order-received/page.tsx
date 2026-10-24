import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchStore } from "@/lib/store";
import { storeCopy } from "@/lib/store.copy";
import { OrderReceived } from "@/components/store/StorePageClient";
import { CheckoutSteps } from "@/components/store/CheckoutSteps";

/**
 * `/s/[store]/order-received`. Shows what this tab already knew (sessionStorage),
 * never an API lookup by order id — order ids are guessable numbers and a public
 * read would publish customers' names and addresses.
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
    title: { absolute: store ? `${storeCopy(store.locale).stepDone} | ${store.name}` : "Store" },
    robots: { index: false, follow: false },
  };
}

export default async function StoreOrderReceived({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await fetchStore(slug);
  if (!store) notFound();
  const copy = storeCopy(store.locale);
  return (
    <>
      <CheckoutSteps copy={copy} step={2} store={store.base} />
      <div className="st-wrap st-section">
        <OrderReceived whatsapp={store.whatsapp} />
      </div>
    </>
  );
}
