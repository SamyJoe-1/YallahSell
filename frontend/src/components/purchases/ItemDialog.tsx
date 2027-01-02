"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { toAbsolute } from "@/lib/api/media";
import {
  fetchPurchaseOffers,
  fetchPurchasePrices,
  fetchPurchaseProducts,
  fetchSkuChoices,
  type PurchaseItem,
  type PurchaseKind,
  type PurchaseOffer,
  type PurchasePrice,
  type PurchaseProductRow,
  type PurchaseSkuChoice,
} from "@/lib/api/purchases";
import { CountryFlag } from "@/lib/flag";
import { Icon } from "@/components/shell/icons";
import { Pill } from "@/components/table/cells";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { Stepper } from "@/components/ui/Stepper";
import { Cover, EmptyNote, LoadingRows, MarginText, MoneyInput, Name, cleanAmount, fromQty, isPrice, money, useCountryName, usePurchaseOptions, useRun } from "./ui";

const PER_PAGE = 24;
const KINDS: PurchaseKind[] = ["dropshipping", "service", "cold"];
type Picked = Pick<PurchaseSkuChoice, "skuId" | "code" | "variant" | "countryCode" | "kind" | "owner">;
type Product = { id: number; title: string; image: string | null };

/** A line as the dialog reads it: a saved one, or one still waiting for its order. */
export type LineSeed = Pick<
  PurchaseItem,
  "productId" | "productName" | "productImage" | "skuId" | "skuCode" | "skuVariant" | "skuCountry" | "skuKind" | "skuOwner" | "qty" | "buying" | "buyingCurrency" | "selling" | "sellingCurrency" | "taxPercent" | "receivedQty"
> & { id?: string };

/** What the dialog needs to know about the order, which may not exist yet. */
export interface LineOrder {
  currencyCode: string;
  supplierId: number | null;
  fromCountryId: number | null;
  deliveryFees?: string | null;
  orderedQty?: number;
  /** Units per 1 USD, frozen on the order. A new order uses today's. */
  exchangeRate?: string;
  /** The saved lines: a currency already on the order keeps its rate. */
  lines?: PurchaseItem[];
}

/**
 * Adds or edits one line of an order.
 * 1. product  2. type  3. SKU  4. prices and qty.
 * A step with one choice is skipped.
 */
export function ItemDialog({ open, ...rest }: ItemProps & { open: boolean }) {
  // Mounted per opening: it always starts from the line it was opened for.
  return open ? <ItemSteps {...rest} /> : null;
}

interface ItemProps {
  order: LineOrder;
  /** Edit this line; empty = add one. */
  item: LineSeed | null;
  onClose: () => void;
  onSave: (line: LineSeed) => Promise<void>;
}

function ItemSteps({ order, item, onClose, onSave }: ItemProps) {
  const { t } = useI18n();
  const [step, setStep] = React.useState(item ? 3 : 0);
  const [product, setProduct] = React.useState<Product | null>(
    item ? { id: item.productId, title: item.productName, image: item.productImage } : null,
  );
  const [choices, setChoices] = React.useState<PurchaseSkuChoice[]>([]);
  const [kind, setKind] = React.useState<PurchaseKind | null>(item?.skuKind ?? null);
  const [sku, setSku] = React.useState<Picked | null>(
    item ? { skuId: item.skuId, code: item.skuCode, variant: item.skuVariant, countryCode: item.skuCountry, kind: item.skuKind, owner: item.skuOwner } : null,
  );
  const [opening, setOpening] = React.useState<number | null>(null);

  const toSku = (c: PurchaseSkuChoice): void => {
    setSku(c);
    setStep(3);
  };
  const toKind = (k: PurchaseKind, list: PurchaseSkuChoice[]): void => {
    setKind(k);
    const of = list.filter((c) => c.kind === k);
    if (of.length === 1) toSku(of[0]);
    else setStep(2);
  };

  /** `again`: the user came back to change the choice, so nothing is skipped past it. */
  const pick = async (p: Product, again?: 1 | 2): Promise<void> => {
    setOpening(p.id);
    try {
      const list = await fetchSkuChoices(p.id);
      if (list.length === 0) {
        notify.error(t("pur.noSku"));
        return;
      }
      setProduct(p);
      setChoices(list);
      const kinds = [...new Set(list.map((c) => c.kind))];
      if (again === 2 && kind) setStep(2);
      else if (kinds.length > 1) setStep(1);
      else if (again) {
        setKind(kinds[0]);
        setStep(2);
      } else toKind(kinds[0], list);
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setOpening(null);
    }
  };

  const locked = Boolean(item && item.receivedQty > 0);
  const goTo = (i: number): void => {
    if (i === 0 && !item) setStep(0);
    if ((i === 1 || i === 2) && product && !locked && i < step) void pick(product, i);
  };

  return (
    <Modal open onClose={onClose} size={step === 3 ? "md" : "lg"} title={t(item ? "pur.editProduct" : "pur.addProduct")}>
      <Stepper
        compact
        className="-mt-2 mb-2"
        steps={[{ label: t("pur.stepProduct") }, { label: t("pur.type") }, { label: t("pur.stepSku") }, { label: t("pur.stepPrice") }]}
        current={step}
        onStepClick={goTo}
      />
      {step === 0 && <ProductStep fromCountryId={order.fromCountryId} supplierId={order.supplierId} opening={opening} onPick={(p) => void pick(p)} />}
      {step === 1 && <KindStep choices={choices} value={kind} onBack={item ? undefined : () => setStep(0)} onPick={(k) => toKind(k, choices)} />}
      {step === 2 && (
        <SkuStep
          choices={choices.filter((c) => c.kind === kind)}
          value={sku?.skuId ?? null}
          onBack={() => setStep(new Set(choices.map((c) => c.kind)).size > 1 ? 1 : 0)}
          onPick={toSku}
        />
      )}
      {step === 3 && product && sku && (
        <PriceStep key={sku.skuId} order={order} item={item} product={product} sku={sku} onChangeSku={locked ? undefined : () => void pick(product, 1)} onSave={onSave} />
      )}
    </Modal>
  );
}

const card = (on: boolean): string =>
  cn(
    "rounded-[var(--radius-md)] border text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40",
    on ? "border-primary-500 bg-primary-500/10" : "border-[var(--border)] enabled:hover:border-primary-500 enabled:hover:bg-[var(--surface-muted)]",
  );

function KindStep({
  choices,
  value,
  onBack,
  onPick,
}: {
  choices: PurchaseSkuChoice[];
  value: PurchaseKind | null;
  onBack?: () => void;
  onPick: (k: PurchaseKind) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-3">
        {KINDS.map((k) => {
          const n = choices.filter((c) => c.kind === k).length;
          return (
            <button key={k} type="button" disabled={n === 0} aria-pressed={k === value} onClick={() => onPick(k)} className={cn("flex aspect-square flex-col items-center justify-center gap-2 p-2 text-center", card(k === value))}>
              <Icon name={k === "dropshipping" ? "delivery" : k === "service" ? "storefront" : "coldSales"} size={28} />
              <span className="font-semibold">{t(`pur.kind.${k}`)}</span>
              <span className="text-xs text-[var(--text-muted)]">{n} SKU</span>
            </button>
          );
        })}
      </div>
      {onBack && (
        <div className="flex justify-end">
          <Button variant="outline" onClick={onBack}>
            {t("common.back")}
          </Button>
        </div>
      )}
    </div>
  );
}

function ProductStep({ fromCountryId, supplierId, opening, onPick }: { fromCountryId: number | null; supplierId: number | null; opening: number | null; onPick: (p: Product) => void }) {
  const { t, locale } = useI18n();
  const [query, setQuery] = React.useState("");
  const [type, setType] = React.useState<PurchaseKind | "">("dropshipping");
  const nameOf = useCountryName();
  const { countries } = usePurchaseOptions();
  // Starts on the sourcing country; "" is every country.
  const [chosen, setChosen] = React.useState<string | null>(null);
  const country = chosen ?? countries.find((c) => c.id === fromCountryId)?.code ?? "";
  const countryOptions = [{ value: "", label: t("pur.allCountries") }, ...countries.map((c) => ({ value: c.code, label: nameOf(c) }))];
  const [page, setPage] = React.useState(1);
  const [state, setState] = React.useState<{ rows: PurchaseProductRow[]; total: number } | null>(null);

  React.useEffect(() => {
    let alive = true;
    const timer = window.setTimeout(
      () => {
        const q = new URLSearchParams({ page: String(page), perPage: String(PER_PAGE) });
        if (query.trim()) q.set("search", query.trim());
        if (type) q.set("type", type);
        if (country) q.set("countryCode", country);
        // The price this supplier gives, not the one for any supplier.
        if (supplierId) q.set("priceFor", String(supplierId));
        fetchPurchaseProducts(q)
          .then((r) => {
            if (!alive) return;
            setState((s) => ({ rows: page === 1 ? r.rows : [...(s?.rows ?? []), ...r.rows], total: r.pageInfo.total }));
          })
          .catch((e: unknown) => {
            if (!alive) return;
            setState((s) => s ?? { rows: [], total: 0 });
            notify.error(friendlyMessage(e).message);
          });
      },
      query ? 250 : 0,
    );
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [query, type, country, supplierId, page]);

  return (
    <div>
      <div className="mb-2 flex gap-2">
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
          placeholder={t("pur.search")}
          aria-label={t("pur.search")}
          className="h-8 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs outline-none focus:border-primary-500 sm:h-11 sm:rounded-[var(--radius-md)] sm:px-3 sm:text-sm"
        />
        <div className="w-32 shrink-0 sm:w-44">
          <Select
            compact
            aria-label={t("pur.market")}
            options={countryOptions}
            value={countryOptions.find((o) => o.value === country) ?? null}
            onChange={(o) => {
              setChosen(o?.value ?? "");
              setPage(1);
            }}
          />
        </div>
      </div>
      <div className="mb-3 flex flex-wrap gap-1" role="group" aria-label={t("pur.type")}>
        {(["", ...KINDS] as const).map((k) => (
          <button
            key={k || "all"}
            type="button"
            aria-pressed={type === k}
            onClick={() => {
              setType(k);
              setPage(1);
            }}
            className={cn(
              "h-6 rounded-[var(--radius-sm)] px-2 text-[11px] font-semibold transition-colors sm:h-10 sm:rounded-[var(--radius-md)] sm:px-3 sm:text-xs",
              type === k ? "bg-primary-600 text-white" : "bg-[var(--surface-muted)] text-[var(--text-body)] hover:text-[var(--text)]",
            )}
          >
            {k ? t(`pur.kind.${k}`) : t("pur.nav.all")}
          </button>
        ))}
      </div>
      <div className="max-h-[38vh] cs-scroll-thin overflow-y-auto sm:max-h-[55vh]">
        {state === null ? (
          <LoadingRows rows={4} />
        ) : state.rows.length === 0 ? (
          <EmptyNote>{t("pur.noData")}</EmptyNote>
        ) : (
          <>
            <ul className="flex flex-col gap-2 pe-1">
              {state.rows.map((p) => {
                const title = (locale === "ar" && p.titleAr) || p.title;
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      disabled={opening !== null}
                      onClick={() => onPick({ id: p.id, title, image: p.thumbnail })}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--border)] p-2 text-start transition-colors hover:border-primary-500 disabled:cursor-wait",
                        opening === p.id && "animate-pulse border-primary-500",
                      )}
                    >
                      <span className="relative grid size-11 shrink-0 sm:size-12 place-items-center overflow-hidden rounded-[var(--radius-sm)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                        {p.thumbnail ? (
                          // eslint-disable-next-line @next/next/no-img-element -- dashboard convention: plain <img> for thumbnails
                          <img src={toAbsolute(p.thumbnail)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                        ) : (
                          <Icon name="products" size={22} />
                        )}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="block truncate text-xs font-medium sm:text-sm" title={title}>{title}</span>
                        <span className="flex flex-wrap gap-1">
                          <Pill tone={p.skuStock > 0 ? "info" : "danger"}>{t("pur.stock")} {p.skuStock}</Pill>
                          {p.kinds.map((k) => (
                            <Pill key={k}>{t(`pur.kind.${k}`)}</Pill>
                          ))}
                          {p.price?.buying && <Pill tone="warning">{money(p.price.buying, p.price.buyingCurrency)}</Pill>}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {state.rows.length < state.total && (
              <Button variant="ghost" fullWidth className="mt-3" onClick={() => setPage((p) => p + 1)}>
                {t("common.loadMore")}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function SkuStep({
  choices,
  value,
  onBack,
  onPick,
}: {
  choices: PurchaseSkuChoice[];
  value: string | null;
  onBack: () => void;
  onPick: (c: PurchaseSkuChoice) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-4">
      <div className="grid max-h-[50vh] gap-2 cs-scroll-thin overflow-y-auto sm:grid-cols-2">
        {choices.map((c) => (
          <button key={c.skuId} type="button" aria-pressed={c.skuId === value} onClick={() => onPick(c)} className={cn("flex w-full items-center gap-3 px-3 py-2.5 text-start", card(c.skuId === value))}>
            <CountryFlag code={c.countryCode} size={18} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{c.code}</span>
              {c.variant && <span className="block truncate text-xs text-[var(--text-muted)]">{c.variant}</span>}
              {c.owner && <Name className="text-xs text-[var(--text-muted)]">{c.owner}</Name>}
            </span>
            <Pill>{t("pur.stockN", { n: c.stock })}</Pill>
          </button>
        ))}
      </div>
      <div className="flex justify-end">
        <Button variant="outline" onClick={onBack}>
          {t("common.back")}
        </Button>
      </div>
    </div>
  );
}

interface Suggestion {
  side: "buying" | "selling";
  price: string;
  currency: string;
  /** 1 = the normal price. */
  minQty: number;
  supplier: string | null;
}

/** The price of one piece at `qty`: the biggest offer that quantity reaches, else the normal one. */
function suggest(prices: PurchasePrice[], offers: PurchaseOffer[], qty: number): Suggestion[] {
  const reached = <T extends { minQty: number }>(list: T[]): T[] => {
    const best = Math.max(1, ...list.filter((x) => x.minQty <= qty).map((x) => x.minQty));
    return list.filter((x) => x.minQty === best);
  };
  const buying = prices.filter((p) => p.buying);
  // Selling is the same whoever the supplier is; buying is his own, then "any supplier".
  const offer = offers.filter((o) => o.minQty <= qty).at(-1);
  return [
    ...[...reached(buying.filter((p) => p.supplierId !== null)), ...reached(buying.filter((p) => p.supplierId === null))].map(
      (p): Suggestion => ({ side: "buying", price: p.buying ?? "", currency: p.buyingCurrency, minQty: p.minQty, supplier: p.supplierName }),
    ),
    ...(offer
      ? [{ side: "selling" as const, price: offer.selling, currency: offer.sellingCurrency, minQty: offer.minQty, supplier: null }]
      : prices.filter((p) => p.selling).map((p): Suggestion => ({ side: "selling", price: p.selling ?? "", currency: p.sellingCurrency, minQty: 1, supplier: p.supplierName }))),
  ];
}

function PriceStep({
  order,
  item,
  product,
  sku,
  onChangeSku,
  onSave,
}: {
  order: LineOrder;
  item: LineSeed | null;
  product: Product;
  sku: Picked;
  onChangeSku?: () => void;
  onSave: (line: LineSeed) => Promise<void>;
}) {
  const { t } = useI18n();
  const { currencies, rates } = usePurchaseOptions();
  const { busy, run } = useRun();
  const plain = (v: string | null | undefined): string => (v ? String(Number(v)) : "");
  const [qty, setQty] = React.useState(item ? String(item.qty) : "1");
  const [buying, setBuying] = React.useState(plain(item?.buying));
  const [buyingCurrency, setBuyingCurrency] = React.useState(item?.buyingCurrency ?? order.currencyCode);
  const [selling, setSelling] = React.useState(plain(item?.selling));
  const [sellingCurrency, setSellingCurrency] = React.useState(item?.sellingCurrency ?? order.currencyCode);
  const [tax, setTax] = React.useState(plain(item?.taxPercent) || "0");
  // Units that arrived, only to correct a wrong count downwards.
  const arrived = item?.receivedQty ?? 0;
  const [received, setReceived] = React.useState(String(arrived));
  const [tried, setTried] = React.useState(false);
  const [prices, setPrices] = React.useState<PurchasePrice[]>([]);
  const [offers, setOffers] = React.useState<PurchaseOffer[]>([]);

  React.useEffect(() => {
    let alive = true;
    fetchPurchasePrices(product.id, order.supplierId)
      .then((p) => alive && setPrices(p.filter((x) => x.supplierId === null || x.supplierId === order.supplierId)))
      .catch(() => undefined);
    fetchPurchaseOffers(product.id)
      .then((o) => alive && setOffers(o))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [product.id, order.supplierId]);

  const n = Number(qty);
  const suggested = suggest(prices, offers, n);
  const bad = { qty: !(n >= 1 && n <= 999_999), buying: !isPrice(buying), selling: !isPrice(selling), tax: Number(tax || 0) > 100, received: Number(received || 0) > arrived };
  const cost = n * Number(buying || 0);
  const taxSum = (cost * Number(tax || 0)) / 100;
  const revenue = n * Number(selling || 0);
  const fix = (v: number): string => v.toFixed(2);
  // The server's lineMargin: selling - (buying + VAT + this line's share of the delivery, by units).
  const fees = Number(order.deliveryFees ?? 0);
  const units = (order.orderedQty ?? 0) - (item?.qty ?? 0) + n;
  const feeShare = units > 0 ? (fees * n) / units : 0;
  const single = buyingCurrency === sellingCurrency && (fees === 0 || order.currencyCode === sellingCurrency);
  /** The server's `rateOn`: what 1 of this currency is in the order's. */
  const rateOf = (currency: string): number => {
    if (currency === order.currencyCode) return 1;
    const own = order.lines?.find((l) => l.id === item?.id);
    for (const l of [...(own ? [own] : []), ...(order.lines ?? [])]) {
      if (l.buyingCurrency === currency) return Number(l.buyingRate);
      if (l.sellingCurrency === currency) return Number(l.sellingRate);
    }
    const perUsd = (c: string): number => Number(rates.find((r) => r.currency === c)?.perUsd);
    return Number(order.exchangeRate ?? perUsd(order.currencyCode)) / perUsd(currency);
  };
  // Several currencies: in the order's own, the way the saved line shows it.
  const margin = single
    ? { value: revenue - cost - taxSum - feeShare, currency: sellingCurrency }
    : { value: revenue * rateOf(sellingCurrency) - (cost + taxSum) * rateOf(buyingCurrency) - feeShare, currency: order.currencyCode };

  const save = (): void => {
    setTried(true);
    if (Object.values(bad).some(Boolean)) {
      notify.error(bad.buying || bad.selling ? t("pur.range") : bad.qty ? t("pur.badQty") : bad.tax ? t("pur.badTax") : t("pur.badReceived", { n: arrived }));
      return;
    }
    void run(() =>
      onSave({
        id: item?.id,
        productId: product.id,
        productName: product.title,
        productImage: product.image,
        skuId: sku.skuId,
        skuCode: sku.code,
        skuVariant: sku.variant,
        skuCountry: sku.countryCode,
        skuKind: sku.kind,
        skuOwner: sku.owner,
        receivedQty: Math.min(Number(received || 0), n),
        qty: n,
        buying,
        buyingCurrency,
        selling,
        sellingCurrency,
        taxPercent: tax || "0",
      }),
    );
  };

  const label = "mb-1.5 block text-sm font-medium";
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="flex flex-col gap-4"
    >
      <div className="flex items-center gap-3 rounded-[var(--radius-md)] bg-[var(--surface-muted)] p-2.5">
        <Cover src={product.image} alt={product.title} size={44} />
        <div className="min-w-0 flex-1">
          <Name className="text-sm font-semibold">{product.title}</Name>
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <CountryFlag code={sku.countryCode} size={14} />
            {sku.code}
            {sku.variant && <span>{sku.variant}</span>}
            <Pill>{t(`pur.kind.${sku.kind}`)}</Pill>
            {sku.owner}
          </p>
        </div>
        {onChangeSku && (
          <Button type="button" size="sm" variant="ghost" onClick={onChangeSku}>
            {t("pur.change")}
          </Button>
        )}
      </div>
      {suggested.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-[var(--text-muted)]">{t("pur.suggested")}</span>
          {suggested.map((s, i) => (
            <button
              key={i}
              type="button"
              title={`${t(`pur.${s.side}`)}, ${s.supplier ?? t("pur.anySupplier")}`}
              onClick={() => {
                if (s.side === "buying") {
                  setBuying(plain(s.price));
                  setBuyingCurrency(s.currency);
                } else {
                  setSelling(plain(s.price));
                  setSellingCurrency(s.currency);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors hover:border-primary-500"
            >
              <span className={s.side === "buying" ? "text-warning" : "text-success"}>{money(s.price, s.currency)}</span>
              {s.minQty > 1 && <span className="text-[var(--text-muted)]">{fromQty(s.minQty)}</span>}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <span className={label}>{t("pur.buying")}</span>
          <MoneyInput className="h-11" label={t("pur.buying")} value={buying} onChange={setBuying} currency={buyingCurrency} onCurrency={setBuyingCurrency} currencies={currencies} invalid={tried && bad.buying} />
        </div>
        <div>
          <span className={label}>{t("pur.selling")}</span>
          <MoneyInput className="h-11" label={t("pur.selling")} value={selling} onChange={setSelling} currency={sellingCurrency} onCurrency={setSellingCurrency} currencies={currencies} invalid={tried && bad.selling} />
        </div>
        <label>
          <span className={label}>{t("pur.qty")}</span>
          <input
            inputMode="numeric"
            value={qty}
            aria-invalid={tried && bad.qty}
            onChange={(e) => setQty(cleanAmount(e.target.value).split(".")[0].slice(0, 6))}
            className={cn("h-11 w-full rounded-[var(--radius-md)] border bg-[var(--surface)] px-3 text-sm tabular-nums outline-none focus:border-primary-500", tried && bad.qty ? "border-danger" : "border-[var(--border)]")}
          />
        </label>
        <label>
          <span className={label}>{t("pur.tax")}</span>
          <MoneyInput className="h-11" label={t("pur.tax")} value={tax} onChange={setTax} currency="%" invalid={tried && bad.tax} />
        </label>
        {arrived > 0 && (
          <label>
            <span className={label}>{t("pur.received")}</span>
            <input
              inputMode="numeric"
              value={received}
              aria-invalid={bad.received}
              onChange={(e) => setReceived(cleanAmount(e.target.value).split(".")[0].slice(0, 6))}
              className={cn("h-11 w-full rounded-[var(--radius-md)] border bg-[var(--surface)] px-3 text-sm tabular-nums outline-none focus:border-primary-500", bad.received ? "border-danger" : "border-[var(--border)]")}
            />
          </label>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-x-2 gap-y-2 rounded-[var(--radius-md)] border border-[var(--border)] p-3 text-xs sm:grid-flow-col sm:auto-cols-fr sm:grid-cols-none sm:gap-x-4 sm:text-sm">
        {(
          [
            ["pur.buyingTotal", money(fix(cost), buyingCurrency)],
            ["pur.taxTotal", money(fix(taxSum), buyingCurrency)],
            ...(fees > 0 ? [["pur.delivery", money(fix(feeShare), order.currencyCode)] as const] : []),
            ["pur.sellingTotal", money(fix(revenue), sellingCurrency)],
            ["pur.margin", Number.isFinite(margin.value) ? <MarginText key="m" value={fix(margin.value)} currency={margin.currency} /> : "—"],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="flex flex-wrap items-baseline gap-x-1.5 sm:block">
            <dt className="text-xs text-[var(--text-muted)] after:content-[':'] sm:after:content-none">{t(k)}</dt>
            <dd className="font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex justify-end">
        <Button type="submit" loading={busy}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
