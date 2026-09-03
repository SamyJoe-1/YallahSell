"use client";

import * as React from "react";
import { formatMoney } from "@/lib/catalog";
import type { Money } from "@/lib/catalog";
import type { LandingPage, LandingSku } from "@/lib/landing";
import { submitLandingOrder } from "@/lib/landing";
import type { LandingCopy } from "@/lib/landing.copy";
import { CheckIcon, ClockIcon, LockIcon } from "./icons";

/**
 * The order form — the page's only destination.
 *
 * Every clickable thing on this page leads here: the photo, the sticky bar.
 * That is why there is exactly one of it and why it is never collapsed.
 *
 * FIELDS ARE THE MINIMUM A COURIER NEEDS. Name, phone, city, address. Anything
 * else is a field a customer abandons on. Quantity sits beside the city rather
 * than on its own row because it is a rare edit that should not cost a line.
 */
export function OrderForm({
  page,
  copy,
  sku,
  qty,
  onQty,
  lineTotal,
  sectionRef,
}: {
  page: LandingPage;
  copy: LandingCopy;
  sku: LandingSku | undefined;
  qty: number;
  onQty: (n: number) => void;
  lineTotal: Money | undefined;
  sectionRef: React.MutableRefObject<HTMLElement | null>;
}) {
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [state, setState] = React.useState<"idle" | "sending" | "done">("idle");
  const [failure, setFailure] = React.useState<string | null>(null);

  /*
    Idempotency key, minted ONCE and reused by every retry of this form.
    The customer is on a phone, on a connection that may drop between the
    request leaving and the response arriving. Without a stable key, one buyer
    tapping twice becomes three orders and three confirmation calls. Generated
    lazily on first submit rather than at render, so it never differs between
    the server's HTML and the client's.
  */
  const idemKey = React.useRef<string | null>(null);
  const keyFor = () => {
    if (!idemKey.current) {
      idemKey.current =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `lp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
    return idemKey.current;
  };

  const money = (m: Money) => formatMoney(m, page.locale);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (state === "sending" || state === "done") return;

    const form = e.currentTarget;
    const data = new FormData(form);
    const get = (k: string) => String(data.get(k) ?? "").trim();

    /*
      Client validation is a courtesy, not a control. The server revalidates
      everything, because a public COD endpoint must assume the form was never
      involved. What it buys here is a customer who sees the problem without a
      round trip on a slow connection.
    */
    const next: Record<string, string> = {};
    for (const f of ["fullName", "city", "address"]) {
      if (!get(f)) next[f] = copy.required;
    }
    const digits = get("phone").replace(/\D/g, "");
    if (!digits) next.phone = copy.required;
    else if (digits.length < 7 || digits.length > 12) next.phone = copy.phoneInvalid;

    setErrors(next);
    const firstBad = Object.keys(next)[0];
    if (firstBad) {
      const el = form.querySelector<HTMLElement>(`[name="${firstBad}"]`);
      el?.focus();
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    setState("sending");
    setFailure(null);
    try {
      await submitLandingOrder({
        landingPageId: page.id,
        // The SKU, not a price. The server re-derives what this costs.
        skuCode: sku?.code ?? "",
        quantity: qty,
        fullName: get("fullName"),
        phoneCode: get("phoneCode"),
        phone: digits,
        city: get("city"),
        address: get("address"),
        paymentMethod: get("payment"),
        idempotencyKey: keyFor(),
        utm: readUtm(),
      });
      setState("done");
    } catch (err) {
      setState("idle");
      // The server's own customer-safe message when it gave one; never a stack.
      setFailure(err instanceof Error && err.message ? err.message : copy.orderFailed);
    }
  }

  return (
    <section
      className="lp-card"
      id="lp-order"
      ref={sectionRef as React.RefObject<HTMLElement>}
    >
      <div className="lp-card-head">
        <h2>{copy.orderTitle}</h2>
        {copy.orderPill ? <span className="lp-pill">{copy.orderPill}</span> : null}
      </div>

      {page.flags.urgency && page.offerEndsAt ? (
        <Countdown endsAt={page.offerEndsAt} label={copy.urgencyLabel} locale={page.locale} />
      ) : null}

      <form className="lp-fields" onSubmit={onSubmit} noValidate>
        <Field id="lp-fullName" name="fullName" label={copy.fullName} error={errors.fullName}>
          <input
            className="lp-ctrl"
            id="lp-fullName"
            name="fullName"
            type="text"
            autoComplete="name"
            placeholder={copy.fullNamePlaceholder}
            aria-invalid={errors.fullName ? true : undefined}
          />
        </Field>

        <Field id="lp-phone" name="phone" label={copy.phone} error={errors.phone}>
          <div className="lp-phone">
            <select
              className="lp-ctrl lp-phone-code"
              name="phoneCode"
              defaultValue={page.defaultPhoneCode}
              aria-label={copy.phone}
            >
              {page.phoneCodes.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              className="lp-ctrl lp-phone-num"
              id="lp-phone"
              name="phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder={copy.phonePlaceholder}
              maxLength={14}
              aria-invalid={errors.phone ? true : undefined}
            />
          </div>
        </Field>

        <div className="lp-row2">
          <Field id="lp-city" name="city" label={copy.city} error={errors.city}>
            <select
              className="lp-ctrl"
              id="lp-city"
              name="city"
              defaultValue=""
              aria-invalid={errors.city ? true : undefined}
            >
              <option value="">{copy.cityPlaceholder}</option>
              {page.cities.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>

          <div className="lp-f">
            <label htmlFor="lp-qty">{copy.quantity}</label>
            <select
              className="lp-ctrl lp-num"
              id="lp-qty"
              name="quantity"
              value={qty}
              onChange={(e) => onQty(Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {localeDigits(n, page.locale)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <Field id="lp-address" name="address" label={copy.address} error={errors.address}>
          <input
            className="lp-ctrl"
            id="lp-address"
            name="address"
            type="text"
            autoComplete="street-address"
            placeholder={copy.addressPlaceholder}
            aria-invalid={errors.address ? true : undefined}
          />
        </Field>

        <div className="lp-f">
          <span className="lp-legend" id="lp-pay-label">
            {copy.paymentLabel}
          </span>
          <div className="lp-pay" role="radiogroup" aria-labelledby="lp-pay-label">
            {page.payments.map((p, i) => (
              <label className="lp-pay-opt" key={p.value}>
                <input type="radio" name="payment" value={p.value} defaultChecked={i === 0} />
                <span className="lp-pay-txt">
                  <b>{p.title}</b>
                  <span>{p.sub}</span>
                </span>
                {p.tag ? <span className="lp-pay-tag">{p.tag}</span> : null}
              </label>
            ))}
          </div>
        </div>

        <div className="lp-sum">
          <div>
            <span>
              {copy.summaryItem} ({localeDigits(qty, page.locale)})
            </span>
            <span className="lp-num">{lineTotal ? money(lineTotal) : ""}</span>
          </div>
          <div>
            <span>{copy.summaryShipping}</span>
            {page.freeShipping ? <span className="lp-free">{copy.free}</span> : <span>—</span>}
          </div>
          <div className="lp-total">
            <span>{copy.total}</span>
            <span className="lp-num">{lineTotal ? money(lineTotal) : ""}</span>
          </div>
        </div>

        {failure ? (
          <p className="lp-err" role="alert">
            {failure}
          </p>
        ) : null}

        <button
          className="lp-submit"
          type="submit"
          disabled={state !== "idle"}
          data-done={state === "done" ? "1" : undefined}
        >
          {state === "done" ? <CheckIcon /> : null}
          {state === "idle" ? copy.submit : state === "sending" ? copy.submitting : copy.submitted}
        </button>

        <p className="lp-safe">
          <LockIcon />
          {copy.safeNote}
        </p>
      </form>
    </section>
  );
}

function Field({
  id,
  name,
  label,
  error,
  children,
}: {
  id: string;
  name: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="lp-f">
      <label htmlFor={id}>
        {label}
        {/* An asterisk, never the word "optional" — every field here is
            required, so marking the exceptions is the shorter list. */}
        <span className="lp-req" aria-hidden="true">
          *
        </span>
      </label>
      {children}
      {error ? (
        <span className="lp-err" id={`${name}-err`} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/**
 * One slim countdown line.
 *
 * Rendered empty on the server and filled after mount: the remaining time is
 * derived from the visitor's clock, so any value baked into the HTML would
 * both mismatch on hydration and be wrong for a cached page served hours
 * later. `suppressHydrationWarning` covers the intended difference.
 */
function Countdown({
  endsAt,
  label,
  locale,
}: {
  endsAt: string;
  label: string;
  locale: "ar" | "en";
}) {
  const [text, setText] = React.useState("");

  React.useEffect(() => {
    const end = new Date(endsAt).getTime();
    if (Number.isNaN(end)) return;
    const pad = (n: number) => String(n).padStart(2, "0");
    const tick = () => {
      const s = Math.max(0, Math.round((end - Date.now()) / 1000));
      setText(
        localeDigits(
          `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`,
          locale,
        ),
      );
      return s;
    };
    if (tick() === 0) return;
    const id = window.setInterval(() => {
      if (tick() === 0) window.clearInterval(id);
    }, 1000);
    return () => window.clearInterval(id);
  }, [endsAt, locale]);

  return (
    <p className="lp-urgency">
      <ClockIcon />
      <span>{label}</span>
      <time className="lp-num" dateTime={endsAt} suppressHydrationWarning>
        {text}
      </time>
    </p>
  );
}

const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩";

/** Arabic readers expect ٤٣٣, not 433 — including inside a countdown. */
function localeDigits(v: string | number, locale: "ar" | "en"): string {
  const s = String(v);
  return locale === "ar" ? s.replace(/[0-9]/g, (d) => ARABIC_INDIC[Number(d)]) : s;
}

/**
 * Ad attribution, read from the URL the ad dropped the customer on.
 *
 * Read-only and allow-listed: these values are forwarded to the order record so
 * a merchant can tell which ad set paid for the sale. Anything not on the list
 * is dropped rather than passed through — a public endpoint should not accept
 * arbitrary key/values off a query string.
 */
function readUtm(): Record<string, string> | null {
  if (typeof window === "undefined") return null;
  const allowed = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "gclid"];
  const params = new URLSearchParams(window.location.search);
  const out: Record<string, string> = {};
  for (const k of allowed) {
    const v = params.get(k);
    if (v) out[k] = v.slice(0, 200);
  }
  return Object.keys(out).length ? out : null;
}
