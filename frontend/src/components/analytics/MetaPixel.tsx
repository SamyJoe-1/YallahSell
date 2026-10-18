import Script from "next/script";

/**
 * The PLATFORM's own Meta pixel (YallahSell's ad account).
 *
 * Mounted only in the public marketing layout — never the dashboard or auth
 * pages, where URLs and screens belong to logged-in merchants.
 *
 * Everything pixel-specific comes from ONE env var, `META_PIXEL_ID`. Unset or
 * malformed ⇒ renders nothing: no script, no request, no cost.
 *
 * INTERACTION-GATED LOADING. `lazyOnload` alone was not enough: fbevents.js +
 * its signals config are ~260 KB and measured 750 ms of main-thread blocking on
 * a mobile Lighthouse run of the live home page, the single largest cost on the
 * page. The tiny inline stub below defines `fbq` and queues PageView
 * immediately (so nothing is lost while waiting), but only fetches
 * fbevents.js on the visitor's first scroll / pointer / key / touch. Real
 * visitors interact within seconds; the queued PageView then flushes. A visit
 * with zero interaction is not tracked — that is the accepted trade.
 *
 * NOTE: statically rendered pages bake the id at build time, so changing
 * `META_PIXEL_ID` needs a rebuild (it is a build arg AND a runtime env).
 */
const PIXEL_ID = /^\d{8,20}$/;

export function MetaPixel() {
  const id = process.env.META_PIXEL_ID?.trim();
  if (!id || !PIXEL_ID.test(id)) return null;

  const snippet =
    `!function(f,b){if(f.fbq)return;var n=f.fbq=function(){n.callMethod?` +
    `n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;` +
    `n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];` +
    `var ev=['scroll','pointerdown','keydown','touchstart'],done=0;` +
    `function go(){if(done)return;done=1;ev.forEach(function(e){f.removeEventListener(e,go)});` +
    `var t=b.createElement('script');t.async=!0;t.src='https://connect.facebook.net/en_US/fbevents.js';` +
    `b.head.appendChild(t)}` +
    `ev.forEach(function(e){f.addEventListener(e,go,{passive:!0,once:!0})})}(window,document);` +
    `fbq('init',${JSON.stringify(id)});fbq('track','PageView');`;

  return <Script id="meta-pixel" strategy="afterInteractive">{snippet}</Script>;
}
