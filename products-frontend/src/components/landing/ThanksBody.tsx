"use client";

import * as React from "react";
import { formatMoney } from "@/lib/catalog";
import { localeDigits } from "@/lib/text";
import { CheckIcon } from "./icons";
import { WhatsAppIcon } from "./LandingExtras";
import { thanksKey, type ThanksSummary } from "./order-client";

const noopSubscribe = () => () => {};

/**
 * The thank-you page's client half: reads the summary the form left in
 * sessionStorage. With none (a reload in a new tab, private mode) it still
 * renders the confirmation and next steps — just without the order number.
 */
export function ThanksBody({
  slug,
  locale,
  title,
  body,
  callNote,
  orderLabel,
  totalLabel,
  whatsapp,
  whatsappLabel,
  store,
  storeLabel,
  backLabel,
}: {
  slug: string;
  locale: "ar" | "en";
  title: string;
  body: string;
  callNote: string;
  orderLabel: string;
  totalLabel: string;
  whatsapp: string | null;
  whatsappLabel: string;
  store: { slug: string; name: string } | null;
  storeLabel: string;
  backLabel: string;
}) {
  // sessionStorage is an external store: read it through
  // `useSyncExternalStore` (null on the server, the stored value on the
  // client) rather than copying it into state from an effect.
  const raw = React.useSyncExternalStore(
    noopSubscribe,
    () => {
      try {
        return sessionStorage.getItem(thanksKey(slug));
      } catch {
        return null; // private mode — generic thanks
      }
    },
    () => null,
  );
  const summary = React.useMemo<ThanksSummary | null>(() => {
    try {
      return raw ? (JSON.parse(raw) as ThanksSummary) : null;
    } catch {
      return null;
    }
  }, [raw]);

  const waText = summary
    ? `${orderLabel} #${summary.orderId} — ${summary.title}`
    : backLabel;

  return (
    <section className="lp-card lp-thanks" aria-live="polite">
      <span className="lp-thanks-ok" aria-hidden="true">
        <CheckIcon />
      </span>
      <h1>{title}</h1>
      <p>{body}</p>

      {summary ? (
        <dl className="lp-sum lp-thanks-sum">
          <div>
            <dt>{orderLabel}</dt>
            <dd className="lp-num">#{summary.orderId}</dd>
          </div>
          <div>
            <dt>
              {summary.title} ({localeDigits(summary.qty, locale)})
            </dt>
            <dd />
          </div>
          {summary.total ? (
            <div className="lp-total">
              <dt>{totalLabel}</dt>
              <dd className="lp-num">{formatMoney(summary.total, locale)}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      <p className="lp-thanks-note">{callNote}</p>

      <div className="lp-thanks-actions">
        {whatsapp ? (
          <a
            className="lp-submit lp-thanks-wa"
            href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(waText)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <WhatsAppIcon />
            {whatsappLabel}
          </a>
        ) : null}
        {store ? (
          <a className="lp-thanks-link" href={`/s/${store.slug}`}>
            {storeLabel} — {store.name}
          </a>
        ) : (
          <a className="lp-thanks-link" href={`/lp/${slug}`}>
            {backLabel}
          </a>
        )}
      </div>
    </section>
  );
}
