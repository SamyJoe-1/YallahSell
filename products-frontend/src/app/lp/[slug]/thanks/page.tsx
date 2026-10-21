import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchLandingPage } from "@/lib/landing";
import { landingCopy, landingDir } from "@/lib/landing.copy";
import { ThemeStyle } from "@/components/landing/ThemeStyle";
import { ThanksBody } from "@/components/landing/ThanksBody";

/**
 * `/lp/[slug]/thanks` — the post-order page (083).
 *
 * What a seller moving off Shopify/EasyOrders expects after the button: a
 * real confirmation screen with the order number, what happens next (the
 * confirmation call), a way to reach him, and a way back into his store.
 *
 * NOINDEX, and it shows only what this browser tab already knew: the order
 * summary rides in sessionStorage from the form (see `goToThanks`), never an
 * API lookup by order id — an order id is a guessable number and a public
 * read of it would publish customers' names and addresses.
 *
 * The purchase pixel is NOT fired here. It fires in the form, once, on an
 * order the API accepted; firing again on this URL would count every reload
 * of the thank-you page as a sale.
 */
export const revalidate = 21600;

/**
 * `absolute` title, like the landing page itself: this is the merchant's page,
 * and the storefront's default title would put OUR catalogue's name on his
 * customer's confirmation screen — and tell him who the seller sources from.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = await fetchLandingPage(slug);
  return {
    title: { absolute: page ? `${page.merchantName} — ${page.title}` : "Thank you" },
    robots: { index: false, follow: false },
  };
}

export default async function LandingThanks({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = await fetchLandingPage(slug);
  if (!page) notFound();

  const copy = landingCopy(page.locale, page.copy);
  const domId = `lp-${page.id}`;

  return (
    <>
      <ThemeStyle id={domId} theme={page.theme} />
      <div id={domId} className="lp" dir={landingDir(page.locale)} lang={page.locale}>
        <div className="lp-wrap">
          <header className="lp-top">
            <span className="lp-brand">
              <span className="lp-mark" aria-hidden="true">
                {page.merchantMark}
              </span>
              <span className="lp-brand-name">{page.merchantName}</span>
            </span>
          </header>
          <ThanksBody
            slug={page.slug}
            locale={page.locale}
            title={copy.thanksTitle}
            body={page.thankYouMessage || copy.thanksBody}
            callNote={copy.thanksCall}
            orderLabel={copy.orderNumber}
            totalLabel={copy.total}
            whatsapp={page.whatsapp ?? null}
            whatsappLabel={copy.chatWhatsapp}
            store={page.store ?? null}
            storeLabel={copy.keepShopping}
            backLabel={page.title}
          />
        </div>
      </div>
    </>
  );
}
