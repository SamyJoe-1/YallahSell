import Script from "next/script";

/**
 * The PLATFORM's own Meta pixel (YallahSell's ad account) — not a seller's.
 *
 * Sellers' pixels live in `landing/Pixels.tsx` and fire on their `/lp/*` pages.
 * This one must NEVER run there: it would hand a seller's customers to our ad
 * account. `ShellGate` (which already hides the storefront chrome on /lp) wraps
 * this in the root layout for exactly that reason.
 *
 * Everything pixel-specific comes from ONE env var, `META_PIXEL_ID`. Unset or
 * malformed ⇒ renders nothing: no script, no request, no cost.
 *
 * ZERO-IMPACT LOADING: `lazyOnload` injects the snippet after the window `load`
 * event, during idle time. It adds no tag to the initial HTML, nothing in the
 * critical path, nothing that can delay LCP/INP, and no client bundle (this is a
 * server component). `fbevents.js` itself is fetched `async` after that.
 *
 * NOTE: statically rendered pages bake the id at build time, so changing
 * `META_PIXEL_ID` needs a rebuild (it is a build arg AND a runtime env).
 */
const PIXEL_ID = /^\d{8,20}$/;

export function MetaPixel() {
  const id = process.env.META_PIXEL_ID?.trim();
  if (!id || !PIXEL_ID.test(id)) return null;

  const snippet =
    `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?` +
    `n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;` +
    `n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;` +
    `t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}` +
    `(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');` +
    `fbq('init',${JSON.stringify(id)});fbq('track','PageView');`;

  return <Script id="meta-pixel" strategy="lazyOnload">{snippet}</Script>;
}
