"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Pill } from "@/components/table/cells";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { ImageZoom } from "@/components/ui/ImageZoom";
import {
  addOrderItem,
  fetchOrderPicker,
  formatMoney,
  setOrderPrimaryTotal,
  type OrderItemKind,
  type PickerOption,
} from "@/lib/api/orders";

/**
 * The "add a product" dialog, shared by all four kinds.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ONE DIALOG, NOT FOUR
 * ─────────────────────────────────────────────────────────────────────────────
 * Primary, up-sell, cross-sell and free-gift differ in exactly two things: the
 * list the server returns, and whether a price is asked for. Everything else —
 * the search box, the category filter, the thumbnail grid, the quantity step —
 * is identical, and four copies of it would be four places to fix a bug in the
 * search debounce.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE LIST IS SCOPED SERVER-SIDE
 * ─────────────────────────────────────────────────────────────────────────────
 * This component never sends a country or a merchant. The server reads both off
 * the ORDER, so the products offered are always "sold in this order's country,
 * from the stock pool this order may draw on" — and a tampered request cannot
 * widen that.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE SEARCH IS DEBOUNCED, AND THAT IS A LOAD DECISION
 * ─────────────────────────────────────────────────────────────────────────────
 * Every keystroke firing a query means ten requests to type "phone case", each
 * running a text match over a country's SKUs. 250ms of debounce collapses that
 * to one. The server caches the result per filter signature on top, so the
 * SECOND agent typing the same thing pays nothing at all.
 */

const PRICED: Record<OrderItemKind, boolean> = {
  primary: false, // revenue is the order-level total, never a per-line price
  up_sell: true,
  cross_sell: true,
  free_gift: false, // a free gift is free
};

export function ProductPickerDialog({
  open,
  onClose,
  orderId,
  kind,
  sourceSkuId,
  sourceLabel,
  currency,
  seedPrimaryTotal = false,
  canEditPrice = false,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  orderId: string;
  kind: OrderItemKind;
  /** Cross-sell only (036): the primary line's SKU — cross-sell is SKU→SKU. */
  sourceSkuId?: string;
  /** Cross-sell only: the row's own name, shown so the scope is legible. */
  sourceLabel?: string;
  currency: string;
  /**
   * PRIMARY only (043). TRUE on a MANUALLY built drop-shipping order that has no
   * COD yet (`primaryTotal` still 0). The dialog then asks for a per-piece
   * selling price — prefilled from the country policy, floored at
   * `cost + operation` — and on Add also sets the order COD to `price × qty`.
   * FALSE for every order whose COD came from an integration / sheet / landing
   * page, where the COD is the source's number and is only displayed ÷ qty.
   */
  seedPrimaryTotal?: boolean;
  /**
   * Up-sell / cross-sell price box is editable (`orders.sellPrice.edit`, drop-
   * shipping). Otherwise it is shown read-only and NOT sent — the server would
   * refuse an override from a caller without the grant.
   */
  canEditPrice?: boolean;
  /** Called after a successful add so the page can refetch. */
  onAdded: () => Promise<void> | void;
}) {
  const { t, locale } = useI18n();
  const seedingPrimary = kind === "primary" && seedPrimaryTotal;

  const [search, setSearch] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  const [categoryId, setCategoryId] = React.useState<number | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [rows, setRows] = React.useState<PickerOption[]>([]);
  const [categories, setCategories] = React.useState<
    Array<{ id: number; nameEn: string; nameAr: string }>
  >([]);
  const [hasMore, setHasMore] = React.useState(false);

  const [picked, setPicked] = React.useState<PickerOption | null>(null);
  const [qty, setQty] = React.useState(1);
  const [price, setPrice] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  // NOTE there is no "reset on open" effect. The parent MOUNTS this component
  // when the dialog opens and unmounts it when it closes, so every open already
  // starts from these initial values. An effect that re-cleared them would be
  // doing the work React's own lifecycle just did.
  React.useEffect(() => {
    const id = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(id);
  }, [search]);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    fetchOrderPicker({ orderId, kind, sourceSkuId, search: debounced, categoryId })
      .then((r) => {
        // The guard matters: a slow response for "pho" must not overwrite the
        // fast one for "phone case" typed after it.
        if (cancelled) return;
        setRows(r.items);
        setCategories(r.categories);
        setHasMore(r.hasMore);
      })
      .catch((e: Error) => {
        if (!cancelled) notify.error(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, orderId, kind, sourceSkuId, debounced, categoryId]);

  const title = (o: PickerOption): string =>
    locale === "ar" ? o.titleAr || o.titleEn : o.titleEn || o.titleAr;

  const choose = (o: PickerOption): void => {
    setPicked(o);
    // Pre-fill with THE PRICE THIS LINE WILL ACTUALLY SELL AT, resolved by the
    // server — trader+40% on drop-shipping, the merchant's own number on
    // wholesale. It used to prefill the cost basis, which meant the default
    // action on this dialog was to sell at cost.
    // For a primary seed (043) it is the country policy's suggested per-piece
    // price; still editable, floored at o.primaryMinPrice on submit.
    setPrice(
      seedingPrimary
        ? (o.primaryAutoPrice ?? "")
        : PRICED[kind]
          ? (o.offerPrice ?? "")
          : "",
    );
    setQty(1);
  };

  const submit = async (): Promise<void> => {
    if (!picked) return;
    // Primary seed only: validate the per-piece price ONCE, here, on confirm —
    // not live while the field is being typed. Must not fall below
    // `cost + operation`. The server re-checks the resulting COD too.
    if (
      seedingPrimary &&
      picked.primaryMinPrice != null &&
      price.trim() !== "" &&
      Number(price) < Number(picked.primaryMinPrice)
    ) {
      notify.error(
        t("orders.primaryBelowMin", {
          v: formatMoney(picked.primaryMinPrice, currency),
        }),
      );
      return;
    }
    setBusy(true);
    try {
      await addOrderItem({
        orderId,
        skuId: picked.skuId,
        kind,
        qty,
        unitPrice: PRICED[kind] && canEditPrice ? price : undefined,
      });
      // 043 — a manual drop-shipping order has no COD until now. Set it from the
      // confirmed per-piece price × qty. One mutation after the line, one
      // confirmation (this dialog's Add). Server floors it and recomputes.
      if (seedingPrimary && price.trim() !== "") {
        const total = (Math.round(Number(price) * qty * 100) / 100).toFixed(2);
        await setOrderPrimaryTotal(orderId, total);
      }
      notify.success(t("orders.lineAdded"));
      await onAdded();
      onClose();
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      title={t(`orders.add.${kind}`)}
      description={
        kind === "cross_sell" && sourceLabel
          ? t("orders.pickerHintCrossSell", { name: sourceLabel })
          : t("orders.pickerHint")
      }
      footer={
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 text-xs text-[var(--text-muted)]">
            {picked ? (
              <span className="truncate">
                {title(picked)}
                {picked.variety ? ` · ${picked.variety}` : ""}
              </span>
            ) : (
              t("orders.pickerNoSelection")
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              {t("common.cancel")}
            </Button>
            <Button
              onClick={() => void submit()}
              loading={busy}
              disabled={
                !picked ||
                (PRICED[kind] && price.trim() === "") ||
                (seedingPrimary && price.trim() === "")
              }
            >
              {t("common.add")}
            </Button>
          </div>
        </div>
      }
    >
      {/* Search first and full width — it is how the list is actually narrowed
          on a catalogue of thousands, and the category is the secondary cut. */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          data-autofocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("orders.pickerSearch")}
          className="h-11 min-w-0 flex-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] outline-none focus:border-primary-500 focus:ring-2 focus:ring-[var(--ring)]/30"
        />
        <div className="sm:w-56">
          <Select
            isClearable
            placeholder={t("orders.pickerCategory")}
            value={
              categoryId
                ? {
                    value: String(categoryId),
                    label:
                      categories.find((c) => c.id === categoryId)?.[
                        locale === "ar" ? "nameAr" : "nameEn"
                      ] ?? "",
                  }
                : null
            }
            onChange={(o) => setCategoryId(o ? Number(o.value) : null)}
            options={categories.map((c) => ({
              value: String(c.id),
              label: locale === "ar" ? c.nameAr : c.nameEn,
            }))}
          />
        </div>
      </div>

      <div className="mt-3 max-h-[46vh] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)]">
        {loading ? (
          <p className="py-10 text-center text-sm text-[var(--text-muted)]">
            {t("common.loading")}
          </p>
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-[var(--text-muted)]">
            {t("orders.pickerEmpty")}
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {rows.map((o) => {
              const on = picked?.skuId === o.skuId;
              return (
                <li key={o.skuId}>
                  <button
                    type="button"
                    onClick={() => choose(o)}
                    aria-pressed={on}
                    className={
                      "flex w-full items-center gap-3 px-3 py-2 text-start transition " +
                      (on
                        ? "bg-primary-500/10"
                        : "hover:bg-[var(--surface-muted)]")
                    }
                  >
                    <span className="h-10 w-10 shrink-0 overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-muted)]">
                      {o.thumbnail && (
                        // `trigger="inline"` — this sits inside the row's
                        // <button>, so a nested <button> would be invalid HTML.
                        <ImageZoom
                          trigger="inline"
                          src={o.thumbnail}
                          alt={title(o)}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-[var(--text)]">
                        {title(o)}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                        <Pill>{o.code}</Pill>
                        {o.variety && <span>{o.variety}</span>}
                        <span className="tabular-nums">
                          {t("orders.stockCount", { n: o.stock })}
                        </span>
                      </span>
                    </span>
                    {/* The customer-facing price, or nothing at all for the
                        two kinds that have none. A number here for a primary
                        line would be read as "we sell this for X", and its
                        revenue is the order-level total instead. */}
                    {o.offerPrice !== null && (
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--text-strong)]">
                        {formatMoney(o.offerPrice, currency)}
                      </span>
                    )}
                    {kind === "primary" && o.primaryAutoPrice !== null && (
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--text-strong)]">
                        {formatMoney(o.primaryAutoPrice, currency)}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {hasMore && (
          <p className="border-t border-[var(--border)] px-3 py-2 text-center text-[11px] text-[var(--text-muted)]">
            {t("orders.pickerMore")}
          </p>
        )}
      </div>

      {/* Quantity and price appear only once something is selected — an empty
          number box above an unfiltered list is a field with nothing to describe. */}
      {picked && (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-xs font-medium text-[var(--text-muted)]">
            {t("col.qty")}
            <input
              type="number"
              min={1}
              value={qty}
              onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
              className="mt-1 block h-10 w-24 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm tabular-nums text-[var(--text)]"
            />
          </label>

          {(PRICED[kind] || seedingPrimary) && (
            <label className="text-xs font-medium text-[var(--text-muted)]">
              {t("orders.unitPrice")}
              <input
                inputMode="decimal"
                value={price}
                readOnly={PRICED[kind] && !canEditPrice}
                disabled={PRICED[kind] && !canEditPrice}
                onChange={(e) => setPrice(e.target.value)}
                className="mt-1 block h-10 w-36 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm tabular-nums text-[var(--text)] disabled:opacity-60"
              />
            </label>
          )}

          {/* The price this add will carry, always on screen. */}
          <p className="pb-2 text-sm font-semibold tabular-nums text-[var(--text-strong)]">
            {(() => {
              if (kind === "free_gift") return t("orders.giftNoPrice");
              const each = PRICED[kind] || seedingPrimary
                ? price.trim()
                : (picked.primaryAutoPrice ?? "");
              if (each === "" || Number.isNaN(Number(each))) {
                return "No selling price is set for this product — set it in Pricing.";
              }
              return `${formatMoney(each, currency)} × ${qty} = ${formatMoney(
                (Number(each) * qty).toFixed(2),
                currency,
              )}`;
            })()}
          </p>
        </div>
      )}
    </Modal>
  );
}
