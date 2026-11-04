"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { formatMoney } from "@/lib/catalog";
import type { LandingPage, LandingSku } from "@/lib/landing";
import { fetchCheckoutGeo, submitStoreOrder } from "@/lib/store";
import { lineTotal, useCart, type CartLine } from "@/lib/store-cart";
import { localeDigits } from "@/lib/text";
import {
  applyChoiceAvailable,
  canonicalKey,
  indexOf,
  initialSelection,
  isAvailable,
} from "@/lib/variants";
import { offerSaving, readUtm, useIdempotencyKey } from "@/components/landing/order-client";
import { useOrderGuard } from "@/components/security/Turnstile";
import { defaultPhoneCode, nationalNumber } from "@/lib/order-guard";
import { CityPicker } from "@/components/landing/CityPicker";
import { QtyStepper, useAddToCart, useStore } from "./StoreClient";
import { CashIcon, CheckIcon, CloseIcon, LockIcon } from "./icons";
import { WhatsAppIcon } from "@/components/landing/LandingExtras";
import { fireLandingPurchase } from "@/components/landing/Pixels";

/* ══════════════════════════════════════════════════════════════════════════
 * Sort select (category page)
 * ══════════════════════════════════════════════════════════════════════════ */

export function SortSelect({ value, options }: { value: string; options: { value: string; label: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  return (
    <select
      className="st-select"
      value={value}
      aria-label={options[0]?.label}
      onChange={(e) => {
        const next = new URLSearchParams(sp.toString());
        if (e.target.value === "default") next.delete("sort");
        else next.set("sort", e.target.value);
        const qs = next.toString();
        router.push(qs ? `${pathname}?${qs}` : pathname);
      }}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
 * Product page: gallery + buy box, sharing one variety selection
 * ══════════════════════════════════════════════════════════════════════════ */

export function ProductView({ page, countryCode }: { page: LandingPage; countryCode: string }) {
  const { slug, locale, copy, base } = useStore();
  const router = useRouter();
  const addToCart = useAddToCart();
  const index = React.useMemo(() => indexOf(page.skus), [page.skus]);
  const [selection, setSelection] = React.useState<Record<string, string>>(() => initialSelection(index));
  const [qty, setQty] = React.useState(1);
  const sku: LandingSku | undefined = index.byKey.get(canonicalKey(selection)) ?? page.skus[0];
  const [shown, setShown] = React.useState(0);
  const image = page.images[sku?.imageIndex ?? shown] ? (sku?.imageIndex ?? shown) : 0;

  const variety = page.varieties
    .map((g) => g.values.find((v) => v.value === selection[g.key])?.label)
    .filter(Boolean)
    .join(" · ");

  const line = (): CartLine | null =>
    sku
      ? {
          pageId: page.id,
          slug: page.slug,
          skuCode: sku.code,
          title: page.title,
          variety,
          image: page.images[sku.imageIndex ?? 0]?.url ?? page.images[0]?.url ?? null,
          unit: sku.price,
          offers: page.offers,
          qty,
          // The cart refuses to mix countries; the currency is the country's.
          countryCode,
        }
      : null;

  const total = sku ? lineTotal({ unit: sku.price, qty, offers: page.offers }) : null;
  const pct =
    sku?.compareAtPrice && Number(sku.compareAtPrice.amount) > Number(sku.price.amount)
      ? Math.round((1 - Number(sku.price.amount) / Number(sku.compareAtPrice.amount)) * 100)
      : null;

  return (
    <div className="st-pdp">
      {/* ── Gallery ── */}
      <div className="st-gallery">
        <div className="st-gallery-main">
          {pct ? <span className="st-pct">-{localeDigits(pct, locale)}%</span> : null}
          {page.images[image] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={page.images[image].url}
              alt={page.images[image].alt || page.title}
              width={page.images[image].width}
              height={page.images[image].height}
              fetchPriority="high"
            />
          ) : null}
        </div>
        {page.images.length > 1 ? (
          <div className="st-gallery-thumbs">
            {page.images.map((im, i) => (
              <button
                key={i}
                type="button"
                aria-current={i === image ? "true" : undefined}
                onClick={() => setShown(i)}
                aria-label={`${i + 1}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={im.url} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* ── Buy box ── */}
      <div className="st-buy">
        {page.badge ? <span className="st-buy-badge">{page.badge}</span> : null}
        <h1 className="st-buy-title">{page.title}</h1>
        {sku ? (
          <div className="st-buy-price">
            {sku.compareAtPrice ? <s>{formatMoney(sku.compareAtPrice, locale)}</s> : null}
            <b className="st-num">{formatMoney(sku.price, locale)}</b>
          </div>
        ) : null}

        {page.varieties.map((g) => (
          <div key={g.key} className="st-axis" role="group" aria-label={g.label}>
            <span className="st-axis-label">
              {g.label}: <b>{g.values.find((v) => v.value === selection[g.key])?.label}</b>
            </span>
            <div className="st-axis-values">
              {g.values.map((v) => {
                const out = !isAvailable(index, selection, g.key, v.value);
                return (
                  <button
                    key={v.value}
                    type="button"
                    className={g.kind === "swatch" && v.hex ? "st-swatch" : "st-chip"}
                    aria-pressed={selection[g.key] === v.value}
                    data-out={out ? "1" : undefined}
                    title={v.label}
                    style={g.kind === "swatch" && v.hex ? { background: v.hex } : undefined}
                    onClick={() => setSelection((s) => applyChoiceAvailable(index, s, g.key, v.value))}
                  >
                    {g.kind === "swatch" && v.hex ? <span className="st-sr">{v.label}</span> : v.label}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {page.offers.length && sku ? (
          <div className="st-offers" role="radiogroup" aria-label={copy.qty}>
            {[{ qty: 1, total: sku.price.amount, label: null as string | null | undefined }, ...page.offers].map((o) => {
              const saving = o.qty > 1 ? offerSaving(sku.price, { qty: o.qty, total: o.total }) : null;
              return (
                <label key={o.qty} className="st-offer" data-on={qty === o.qty ? "1" : undefined}>
                  <input type="radio" name="offer" checked={qty === o.qty} onChange={() => setQty(o.qty)} />
                  <span className="st-offer-q">× {localeDigits(o.qty, locale)}</span>
                  {o.label ? <span className="st-offer-tag">{o.label}</span> : null}
                  <span className="st-offer-p st-num">
                    {formatMoney({ ...sku.price, amount: o.total }, locale)}
                    {saving ? (
                      <small>
                        {copy.save} {formatMoney(saving, locale)}
                      </small>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </div>
        ) : null}

        <div className="st-buy-actions">
          <QtyStepper value={qty} onChange={setQty} locale={locale} label={copy.qty} />
          <button
            type="button"
            className="st-btn st-btn-dark"
            disabled={!sku?.inStock}
            onClick={() => {
              const l = line();
              if (l) addToCart(l);
            }}
          >
            {sku?.inStock ? copy.addToCart : copy.soldOut}
          </button>
          <button
            type="button"
            className="st-btn st-btn-main"
            disabled={!sku?.inStock}
            onClick={() => {
              const l = line();
              if (l && addToCart(l)) router.push(`${base}/checkout`);
            }}
          >
            {copy.buyNow}
          </button>
        </div>
        {total && qty > 1 ? (
          <p className="st-buy-total">
            {copy.total}: <b className="st-num">{formatMoney(total, locale)}</b>
          </p>
        ) : null}

        <ul className="st-buy-trust">
          {page.trust.slice(0, 4).map((t, i) => (
            <li key={i}>
              <CheckIcon size={16} />
              <span>
                <b>{t.title}</b> {t.sub}
              </span>
            </li>
          ))}
          <li>
            <CashIcon size={16} />
            <span>
              <b>{copy.cod}</b> {copy.codSub}
            </span>
          </li>
        </ul>
        {page.whatsapp ? (
          <a
            className="st-buy-wa"
            href={`https://wa.me/${page.whatsapp}?text=${encodeURIComponent(page.title)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <WhatsAppIcon /> {copy.whatsappUs}
          </a>
        ) : null}
      </div>

      {/* ── Sticky bar (mobile) ── */}
      <div className="st-stickybuy">
        <span className="st-stickybuy-price st-num">{total ? formatMoney(total, locale) : ""}</span>
        <button
          type="button"
          className="st-btn st-btn-main"
          disabled={!sku?.inStock}
          onClick={() => {
            const l = line();
            if (l) addToCart(l);
          }}
        >
          {copy.addToCart}
        </button>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
 * Cart page
 * ══════════════════════════════════════════════════════════════════════════ */

export function CartView() {
  const { slug, locale, copy, base } = useStore();
  const { lines, subtotal, setQty, remove } = useCart(slug);
  if (!lines.length) {
    return (
      <div className="st-empty">
        <p>{copy.emptyCart}</p>
        <Link href={`${base}/c/all`} className="st-btn st-btn-main">
          {copy.continueShopping}
        </Link>
      </div>
    );
  }
  return (
    <div className="st-cartpage">
      <table className="st-carttable">
        <thead>
          <tr>
            <th colSpan={2}>{copy.product}</th>
            <th>{copy.price}</th>
            <th>{copy.qty}</th>
            <th>{copy.subtotal}</th>
            <th aria-label={copy.remove} />
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={`${l.pageId}:${l.skuCode}`}>
              <td className="st-ct-img">
                {l.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={l.image} alt="" width={72} height={72} />
                ) : null}
              </td>
              <td>
                <Link href={`${base}/p/${l.slug}`} className="st-ct-title">
                  {l.title}
                </Link>
                {l.variety ? <span className="st-dline-var">{l.variety}</span> : null}
              </td>
              <td className="st-num" data-label={copy.price}>
                {formatMoney(l.unit, locale)}
              </td>
              <td data-label={copy.qty}>
                <QtyStepper value={l.qty} onChange={(n) => setQty(l.pageId, l.skuCode, n)} locale={locale} label={copy.qty} />
              </td>
              <td className="st-num" data-label={copy.subtotal}>
                <b>{formatMoney(lineTotal(l), locale)}</b>
              </td>
              <td>
                <button type="button" className="st-dline-x" onClick={() => remove(l.pageId, l.skuCode)} aria-label={copy.remove}>
                  <CloseIcon size={14} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <aside className="st-summary">
        <h2>{copy.total}</h2>
        <div className="st-sumrow">
          <span>{copy.subtotal}</span>
          <b className="st-num">{subtotal ? formatMoney(subtotal, locale) : ""}</b>
        </div>
        <div className="st-sumrow st-sumrow-total">
          <span>{copy.total}</span>
          <b className="st-num">{subtotal ? formatMoney(subtotal, locale) : ""}</b>
        </div>
        <Link href={`${base}/checkout`} className="st-btn st-btn-main st-btn-block">
          {copy.checkout}
        </Link>
      </aside>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
 * Checkout (COD)
 * ══════════════════════════════════════════════════════════════════════════ */

export function CheckoutView({ freeShipping }: { freeShipping: boolean }) {
  const { slug, locale, copy, base } = useStore();
  const router = useRouter();
  const { lines, subtotal, clear } = useCart(slug);
  const keyFor = useIdempotencyKey();
  const guard = useOrderGuard(locale);
  const [geo, setGeo] = React.useState<{ cities: string[]; phoneCodes: string[]; defaultPhoneCode: string } | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [state, setState] = React.useState<"idle" | "sending">("idle");
  const [failure, setFailure] = React.useState<string | null>(null);
  const firstSlug = lines[0]?.slug;

  // Cities and dial codes come from the first cart page (all lines share its
  // country — the cart enforces it, the server re-checks it).
  React.useEffect(() => {
    if (!firstSlug) return;
    let alive = true;
    fetchCheckoutGeo(firstSlug)
      .then((g) => alive && setGeo(g))
      .catch(() => alive && setGeo(null));
    return () => {
      alive = false;
    };
  }, [firstSlug]);

  if (!lines.length) {
    return (
      <div className="st-empty">
        <p>{copy.emptyCart}</p>
        <Link href={`${base}/c/all`} className="st-btn st-btn-main">
          {copy.continueShopping}
        </Link>
      </div>
    );
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (state === "sending") return;
    const data = new FormData(e.currentTarget);
    const get = (k: string) => String(data.get(k) ?? "").trim();
    const next: Record<string, string> = {};
    for (const f of ["fullName", "city", "address"]) if (!get(f)) next[f] = copy.required;
    // 104 — the SAME rules the API applies: nothing is sent until valid.
    const digits = nationalNumber(get("phoneCode"), get("phone")) ?? "";
    if (!get("phone")) next.phone = copy.required;
    else if (!digits) next.phone = copy.phoneInvalid;
    if (get("city") && !(geo?.cities ?? []).includes(get("city"))) next.city = copy.required;
    setErrors(next);
    if (Object.keys(next).length) {
      e.currentTarget.querySelector<HTMLElement>(`[name="${Object.keys(next)[0]}"]`)?.focus();
      return;
    }
    setState("sending");
    setFailure(null);
    try {
      const res = await guard.run((extra) => submitStoreOrder({
        ...extra,
        storeSlug: slug,
        idempotencyKey: keyFor(),
        fullName: get("fullName"),
        phoneCode: get("phoneCode"),
        phone: digits,
        city: get("city"),
        address: get("address"),
        items: lines.map((l) => ({ landingPageId: l.pageId, skuCode: l.skuCode, quantity: l.qty })),
        utm: readUtm(),
      }));
      try {
        sessionStorage.setItem(
          `ys-order:${slug}`,
          JSON.stringify({
            orderIds: res.orderIds,
            total: subtotal ? { ...subtotal, amount: res.total } : null,
            lines: lines.map((l) => ({ title: l.title, variety: l.variety, qty: l.qty, image: l.image })),
            name: get("fullName"),
          }),
        );
      } catch {
        /* private mode */
      }
      // 085 — conversion to the store's pixels: once, only for an order the
      // API accepted, never for a retry it recognised as the same checkout.
      if (!res.duplicate) {
        fireLandingPurchase({
          value: Number(res.total),
          currency: res.currencyCode,
          orderId: res.orderIds.join(","),
          contentId: lines.map((l) => l.skuCode).join(","),
          quantity: lines.reduce((n, l) => n + l.qty, 0),
        });
      }
      clear();
      router.push(`${base}/order-received`);
    } catch (err) {
      setState("idle");
      setFailure(err instanceof Error && err.message ? err.message : copy.required);
    }
  }

  return (
    <form className="st-checkout" onSubmit={onSubmit} noValidate>
      <section className="st-co-billing">
        <h2>{copy.billing}</h2>
        <Field label={copy.fullName} error={errors.fullName}>
          <input name="fullName" autoComplete="name" className="st-input" />
        </Field>
        <Field label={copy.phone} error={errors.phone}>
          <div className="st-phone">
            <input name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" className="st-input" dir="ltr" maxLength={14} />
            <select name="phoneCode" className="st-input st-phone-code" defaultValue={defaultPhoneCode(geo?.phoneCodes ?? [], geo?.defaultPhoneCode)} key={geo ? "ready" : "x"}>
              {(geo?.phoneCodes ?? []).map((c) => (
                <option key={c} value={c}>
                  +{c}
                </option>
              ))}
            </select>
          </div>
        </Field>
        <Field label={copy.city} error={errors.city}>
          <CityPicker className="st-input" cities={geo?.cities ?? []} placeholder={copy.cityPh} invalid={Boolean(errors.city)} key={geo ? "ready" : "x"} />
        </Field>
        <Field label={copy.address} error={errors.address}>
          <input name="address" autoComplete="street-address" placeholder={copy.addressPh} className="st-input" />
        </Field>
      </section>

      <aside className="st-co-order">
        <h2>{copy.yourOrder}</h2>
        <div className="st-co-box">
          <div className="st-co-head">
            <span>{copy.product}</span>
            <span>{copy.subtotal}</span>
          </div>
          {lines.map((l) => (
            <div key={`${l.pageId}:${l.skuCode}`} className="st-co-line">
              {l.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={l.image} alt="" width={48} height={48} />
              ) : null}
              <span className="st-co-name">
                {l.title}
                {l.variety ? <small>{l.variety}</small> : null}
                <small>× {localeDigits(l.qty, locale)}</small>
              </span>
              <b className="st-num">{formatMoney(lineTotal(l), locale)}</b>
            </div>
          ))}
          <div className="st-sumrow">
            <span>{copy.subtotal}</span>
            <b className="st-num">{subtotal ? formatMoney(subtotal, locale) : ""}</b>
          </div>
          <div className="st-sumrow">
            <span>{copy.shipping}</span>
            {freeShipping ? <b className="st-free">{copy.free}</b> : <span>{copy.calcAtCall}</span>}
          </div>
          <div className="st-sumrow st-sumrow-total">
            <span>{copy.total}</span>
            <b className="st-num">{subtotal ? formatMoney(subtotal, locale) : ""}</b>
          </div>
        </div>

        <fieldset className="st-co-pay">
          <legend>{copy.payment}</legend>
          <label className="st-co-payopt">
            <input type="radio" name="payment" value="cod" defaultChecked />
            <CashIcon size={20} />
            <span>
              <b>{copy.cod}</b>
              <small>{copy.codSub}</small>
            </span>
          </label>
        </fieldset>

        <p className="st-co-note">
          <LockIcon size={14} /> {copy.agree}
        </p>
        {guard.ui}
        {failure ? (
          <p className="st-err" role="alert">
            {failure}
          </p>
        ) : null}
        <button type="submit" className="st-btn st-btn-dark st-btn-block st-btn-lg" disabled={state === "sending" || !geo}>
          {state === "sending" ? copy.placing : copy.placeOrder}
        </button>
      </aside>
    </form>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="st-field">
      <span>
        {label} <span className="st-req">*</span>
      </span>
      {children}
      {error ? (
        <span className="st-err" role="alert">
          {error}
        </span>
      ) : null}
    </label>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
 * Order received
 * ══════════════════════════════════════════════════════════════════════════ */

interface Received {
  orderIds: string[];
  total: { amount: string; currencyCode: string; currencySymbol?: string } | null;
  lines: { title: string; variety: string; qty: number; image?: string | null }[];
  name: string;
}
const noop = () => () => {};

export function OrderReceived({ whatsapp }: { whatsapp?: string | null }) {
  const { slug, locale, copy, base } = useStore();
  const raw = React.useSyncExternalStore(
    noop,
    () => {
      try {
        return sessionStorage.getItem(`ys-order:${slug}`);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const r = React.useMemo<Received | null>(() => {
    try {
      return raw ? (JSON.parse(raw) as Received) : null;
    } catch {
      return null;
    }
  }, [raw]);

  return (
    <section className="st-received">
      <span className="st-received-ok">
        <CheckIcon size={34} />
      </span>
      <h1>{copy.thanksTitle}</h1>
      <p>{copy.thanksBody}</p>
      {r ? (
        <div className="st-co-box">
          <div className="st-sumrow">
            <span>{copy.orderNo}</span>
            <b className="st-num">{r.orderIds.map((id) => `#${id}`).join(" · ")}</b>
          </div>
          {r.lines.map((l, i) => (
            <div key={i} className="st-co-line">
              {l.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={l.image} alt="" width={48} height={48} />
              ) : null}
              <span className="st-co-name">
                {l.title}
                {l.variety ? <small>{l.variety}</small> : null}
              </span>
              <span className="st-num">× {localeDigits(l.qty, locale)}</span>
            </div>
          ))}
          {r.total ? (
            <div className="st-sumrow st-sumrow-total">
              <span>{copy.total}</span>
              <b className="st-num">{formatMoney(r.total, locale)}</b>
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="st-received-actions">
        {whatsapp ? (
          <a
            className="st-btn st-btn-wa"
            href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(
              r ? `${copy.orderNo} ${r.orderIds.map((i) => `#${i}`).join(" ")}` : copy.chat,
            )}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <WhatsAppIcon /> {copy.chat}
          </a>
        ) : null}
        <Link href={base || "/"} className="st-btn st-btn-outline">
          {copy.continueShopping}
        </Link>
      </div>
    </section>
  );
}
