"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { formatMoney } from "@/lib/catalog";
import type { LandingPage, LandingSku } from "@/lib/landing";
import { submitLandingOrder } from "@/lib/landing";
import type { LandingCopy } from "@/lib/landing.copy";
import { localeDigits } from "@/lib/text";
import { CheckIcon, LockIcon } from "./icons";
import { Countdown } from "./Countdown";
import {
  goToThanks,
  lineTotalFor,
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
 * The flyer template's order form — deliberately smaller than `OrderForm`.
 *
 * WHAT IS MISSING ON PURPOSE. No variety picker (the flyer sells one fixed
 * offer — a product needing choices belongs on the `card` template). No
 * payment radio group — a flyer funnel is cash-on-delivery only, so the sole
 * payment method renders as a plain labelled line instead of a control with
 * state. No gallery, no rail, no sticky bar: the images above already made
 * the pitch and every one of them already links here. What is left is the
 * four fields a courier actually needs, a quantity stepper, a receipt, and a
 * submit button — the same idempotency and UTM handling as the card template,
 * imported rather than re-typed (see `./order-client`), because retrying that
 * logic per template is exactly how one of them quietly stops being safe.
 */
export function FlyerForm({
  page,
  copy,
  sku,
}: {
  page: LandingPage;
  copy: LandingCopy;
  sku: LandingSku | undefined;
}) {
  const [qty, setQty] = React.useState(1);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [state, setState] = React.useState<"idle" | "sending" | "done">("idle");
  const [failure, setFailure] = React.useState<string | null>(null);
  const keyFor = useIdempotencyKey();
  const capture = useLeadCapture(page, keyFor, sku, qty);
  const router = useRouter();
  const guard = useOrderGuard(page.locale);
  const hasOffers = page.offers.length > 0 && Boolean(sku);

  const unit = sku?.price;
  const total = lineTotalFor(unit, qty, page.offers);
  const money = (m: NonNullable<typeof total>) => formatMoney(m, page.locale);
  const payment = page.payments[0];

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (state !== "idle") return;

    const form = e.currentTarget;
    const data = new FormData(form);
    const get = (k: string) => String(data.get(k) ?? "").trim();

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
        skuCode: sku?.code ?? "",
        quantity: qty,
        fullName: get("fullName"),
        phoneCode: get("phoneCode"),
        phone: digits,
        city: get("city"),
        address: get("address"),
        paymentMethod: payment?.value ?? "cod",
        idempotencyKey: keyFor(),
        utm: readUtm(),
      }));
      reportPurchase(result, sku, qty, total);
      setState("done");
      goToThanks(router.push, page, {
        orderId: result.id,
        title: page.title,
        qty,
        total: total ?? null,
        name: get("fullName"),
      });
    } catch (err) {
      setState("idle");
      setFailure(err instanceof Error && err.message ? err.message : copy.orderFailed);
    }
  }

  return (
    <section className="lp-card" id="lp-order">
      <div className="lp-card-head">
        <h2>{copy.orderTitle}</h2>
        {copy.orderPill ? <span className="lp-pill">{copy.orderPill}</span> : null}
      </div>

      {page.flags.urgency && page.offerEndsAt ? (
        <Countdown endsAt={page.offerEndsAt} label={copy.urgencyLabel} locale={page.locale} />
      ) : null}

      <form className="lp-fields" onSubmit={onSubmit} onBlur={capture} noValidate>
        <div className="lp-f">
          <label htmlFor="lp-fullName">
            {copy.fullName}
            <span className="lp-req" aria-hidden="true">*</span>
          </label>
          <input
            className="lp-ctrl"
            id="lp-fullName"
            name="fullName"
            type="text"
            autoComplete="name"
            placeholder={copy.fullNamePlaceholder}
            aria-invalid={errors.fullName ? true : undefined}
          />
          {errors.fullName ? <span className="lp-err" role="alert">{errors.fullName}</span> : null}
        </div>

        <div className="lp-f">
          <label htmlFor="lp-phone">
            {copy.phone}
            <span className="lp-req" aria-hidden="true">*</span>
          </label>
          <div className="lp-phone">
            <select
              className="lp-ctrl lp-phone-code"
              name="phoneCode"
              defaultValue={defaultPhoneCode(page.phoneCodes, page.defaultPhoneCode)}
              aria-label={copy.phone}
            >
              {page.phoneCodes.map((c) => (
                <option key={c} value={c}>{c}</option>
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
          {errors.phone ? <span className="lp-err" role="alert">{errors.phone}</span> : null}
        </div>

        <div className={hasOffers ? undefined : "lp-row2"}>
          <div className="lp-f">
            <label htmlFor="lp-city">
              {copy.city}
              <span className="lp-req" aria-hidden="true">*</span>
            </label>
            <CityPicker
              id="lp-city"
              className="lp-ctrl"
              cities={page.cities}
              placeholder={copy.cityPlaceholder}
              invalid={Boolean(errors.city)}
            />
            {errors.city ? <span className="lp-err" role="alert">{errors.city}</span> : null}
          </div>

          {hasOffers ? null : (
            <div className="lp-f">
              <label htmlFor="lp-qty">{copy.quantity}</label>
              <select
                className="lp-ctrl lp-num"
                id="lp-qty"
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>{localeDigits(n, page.locale)}</option>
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
            onQty={setQty}
            copy={copy}
            locale={page.locale}
          />
        ) : null}

        <div className="lp-f">
          <label htmlFor="lp-address">
            {copy.address}
            <span className="lp-req" aria-hidden="true">*</span>
          </label>
          <input
            className="lp-ctrl"
            id="lp-address"
            name="address"
            type="text"
            autoComplete="street-address"
            placeholder={copy.addressPlaceholder}
            aria-invalid={errors.address ? true : undefined}
          />
          {errors.address ? <span className="lp-err" role="alert">{errors.address}</span> : null}
        </div>

        {/* One payment method, stated rather than chosen — a flyer funnel is
            cash-on-delivery only, so a radio group would just be a control
            with a single, unchangeable answer. */}
        {payment ? (
          <div className="lp-pay-opt" aria-hidden="true">
            <span className="lp-pay-txt">
              <b>{payment.title}</b>
              <span>{payment.sub}</span>
            </span>
          </div>
        ) : null}

        <div className="lp-sum">
          <div>
            <span>{copy.summaryItem} ({localeDigits(qty, page.locale)})</span>
            <span className="lp-num">{total ? money(total) : ""}</span>
          </div>
          <div>
            <span>{copy.summaryShipping}</span>
            {page.freeShipping ? <span className="lp-free">{copy.free}</span> : <span>—</span>}
          </div>
          <div className="lp-total">
            <span>{copy.total}</span>
            <span className="lp-num">{total ? money(total) : ""}</span>
          </div>
        </div>

        {guard.ui}
        {failure ? <p className="lp-err" role="alert">{failure}</p> : null}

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

