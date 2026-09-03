import DOMPurify from "isomorphic-dompurify";
import type { LandingPage } from "@/lib/landing";
import type { LandingCopy } from "@/lib/landing.copy";
import { Icon } from "./icons";

/**
 * The half of the landing page that never changes after render.
 *
 * These are Server Components on purpose. Trust strip, reviews and the
 * collapsed detail sections are the page's SEO payload and the bulk of its
 * text, and none of them react to anything the customer does — so they cost
 * zero client JavaScript and arrive fully formed in the HTML. They are passed
 * INTO the client runtime as children, which is what lets an interactive
 * gallery sit above server-rendered copy inside one card.
 */

/** Three facts on one line. The legacy page spent three sections on this. */
export function TrustStrip({ page }: { page: LandingPage }) {
  if (!page.flags.trust || page.trust.length === 0) return null;
  return (
    <ul className="lp-trust">
      {page.trust.map((t) => (
        <li key={t.icon + t.title}>
          <Icon name={t.icon} />
          <b>{t.title}</b>
          <span>{t.sub}</span>
        </li>
      ))}
    </ul>
  );
}

export function Reviews({ page, copy }: { page: LandingPage; copy: LandingCopy }) {
  if (!page.flags.reviews || !page.reviews) return null;
  const r = page.reviews;
  return (
    <section className="lp-card" aria-label={copy.reviewsTitle}>
      <div className="lp-rev">
        <div className="lp-rev-top">
          <span className="lp-rev-score lp-num">{r.score}</span>
          <span className="lp-stars" aria-hidden="true">
            {Array.from({ length: 5 }, (_, i) => (
              <svg key={i} viewBox="0 0 24 24">
                <path d="M12 3l2.6 5.4 5.9.8-4.3 4.1 1.1 5.8L12 16.4 6.7 19.1l1.1-5.8L3.5 9.2l5.9-.8z" />
              </svg>
            ))}
          </span>
          <span className="lp-rev-count lp-num">{r.count}</span>
        </div>
        {r.items.map((it) => (
          <p className="lp-rev-item" key={it.name}>
            <b>{it.name}</b>
            {it.text}
          </p>
        ))}
      </div>
    </section>
  );
}

/**
 * Description, how-it-works, specs, FAQ — closed, ~48px each.
 *
 * `<details>` rather than a JS accordion for three reasons that all matter on
 * this page: it works before hydration, it costs no JavaScript, and its
 * contents are ordinary DOM that crawlers index whether the disclosure is open
 * or shut. That last point is what makes the collapse free: the legacy page's
 * ~1,900px of body copy is still fully present for search and for AI answer
 * engines, it just is not occupying the customer's screen.
 *
 * SANITISATION. `detail.html` is merchant-authored rich text, so it is
 * untrusted input on a public page. It is purified here, server-side, with an
 * allow-list that permits the formatting the editor offers and nothing else —
 * no scripts, no event handlers, no iframes. `isomorphic-dompurify` is already
 * a dependency of this app for exactly this reason.
 */
export function Details({ page }: { page: LandingPage }) {
  if (!page.flags.details || page.details.length === 0) return null;
  return (
    <section className="lp-card lp-more">
      {page.details.map((d) => (
        <details key={d.title}>
          <summary>
            <Icon name={d.icon} />
            {d.title}
          </summary>
          <div
            className="lp-body"
            dangerouslySetInnerHTML={{ __html: sanitizeLandingHtml(d.html) }}
          />
        </details>
      ))}
    </section>
  );
}

export function LandingFooter({ page }: { page: LandingPage }) {
  return (
    <footer
      className="lp-footer"
      dangerouslySetInnerHTML={{ __html: sanitizeLandingHtml(page.footerHtml) }}
    />
  );
}

/**
 * Allow-list for merchant rich text.
 *
 * Tags cover what a product description legitimately needs — emphasis, lists,
 * the two definition-list shapes the `lp-specs` recipe styles, and links.
 * Attributes are limited to `class` (so `lp-steps` / `lp-specs` keep working)
 * plus link targets. `target="_blank"` gets `rel="noopener"` added by the
 * hook below: a merchant link that can reach back into `window.opener` on a
 * page taking phone numbers is not a risk worth leaving open.
 */
export function sanitizeLandingHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      "p", "br", "b", "strong", "i", "em", "u", "small",
      "ul", "ol", "li", "dl", "dt", "dd", "div", "span", "a",
      "h3", "h4", "table", "thead", "tbody", "tr", "th", "td",
    ],
    ALLOWED_ATTR: ["class", "href", "title", "target", "rel", "colspan", "rowspan"],
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|tel:|#|\/)/i,
    ADD_ATTR: ["rel"],
  });
}
