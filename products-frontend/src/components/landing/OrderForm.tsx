"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { formatMoney } from "@/lib/catalog";
import type { Money } from "@/lib/catalog";
import type { LandingPage, LandingSku } from "@/lib/landing";
import { submitLandingOrder } from "@/lib/landing";
import type { LandingCopy } from "@/lib/landing.copy";
import { localeDigits } from "@/lib/text";
import { CheckIcon, LockIcon } from "./icons";
import { Countdown } from "./Countdown";
import {
  goToThanks,
  readUtm,
  reportPurchase,
  useIdempotencyKey,
  useLeadCapture,
} from "./order-client";
import { OfferPicker } from "./OfferPicker";
import { useOrderGuard } from "@/components/security/Turnstile";
import { defaultPhoneCode, nationalNumber } from "@/lib/order-guard";
import { CityPicker } from "./CityPicker";
import { LandingAddToCart } from "./LandingCart";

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

  const keyFor = useIdempotencyKey();
  const capture = useLeadCapture(page, keyFor, sku, qty);
  const guard = useOrderGuard(page.locale);
  const router = useRouter();
  const hasOffers = page.offers.length > 0 && Boolean(sku);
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
    // 104 — the SAME rules the API applies (lib/order-guard.ts): nothing is
    // sent until it would be accepted.
    const digits = nationalNumber(get("phoneCode"), get("phone")) ?? "";
    if (!get("phone")) next.phone = copy.required;
    else if (!digits) next.phone = copy.phoneInvalid;
    if (get("city") && !page.cities.includes(get("city"))) next.city = copy.required;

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
      const result = await guard.run((extra) => submitLandingOrder({
        ...extra,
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
      }));
      // Only now, and only if it was not a retry of an order we already have.
      reportPurchase(result, sku, qty, lineTotal);
      setState("done");
      goToThanks(router.push, page, {
        orderId: result.id,
        title: page.title,
        qty,
        total: lineTotal ?? null,
        name: get("fullName"),
      });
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

      <form className="lp-fields" onSubmit={onSubmit} onBlur={capture} noValidate>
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
              defaultValue={defaultPhoneCode(page.phoneCodes, page.defaultPhoneCode)}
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

        <div className={hasOffers ? undefined : "lp-row2"}>
          <Field id="lp-city" name="city" label={copy.city} error={errors.city}>
            <CityPicker
              id="lp-city"
              className="lp-ctrl"
              cities={page.cities}
              placeholder={copy.cityPlaceholder}
              invalid={Boolean(errors.city)}
            />
          </Field>

          {hasOffers ? null : (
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
          )}
        </div>

        {hasOffers && sku ? (
          <OfferPicker
            unit={sku.price}
            offers={page.offers}
            qty={qty}
            onQty={onQty}
            copy={copy}
            locale={page.locale}
          />
        ) : null}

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

        {guard.ui}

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

        <LandingAddToCart page={page} sku={sku} qty={qty} />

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

/* `Countdown`, `localeDigits` and `readUtm` moved to shared modules — see
   ./Countdown, lib/text, and ./order-client — so the flyer template's much
   smaller form reuses them instead of forking a second copy. */
