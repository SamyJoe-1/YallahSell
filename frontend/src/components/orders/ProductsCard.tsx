"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Pill } from "@/components/table/cells";
import { useI18n } from "@/lib/i18n";
import { symbolLabel } from "@/lib/currency";
import { notify } from "@/lib/notify";
import { ImageZoom } from "@/components/ui/ImageZoom";
import { Card, CardButton, Empty } from "./ui";
import { ProductPickerDialog } from "./ProductPickerDialog";
import {
  addOrderItem,
  fetchOrderPicker,
  formatMoney,
  removeOrderItem,
  setOrderPrimaryTotal,
  updateOrderItem,
  type OrderDetail,
  type OrderItemKind,
  type OrderItemRow,
} from "@/lib/api/orders";

/**
 * The products section.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE COLUMNS ARE THE SPEC, AND THERE ARE SEVEN OF THEM
 * ═════════════════════════════════════════════════════════════════════════════
 *   SKU · Product · Unit price · Qty · Total · Type · Actions
 *
 * Notably ABSENT: unit cost. It was on this table and it should not have been —
 * cost is what WE pay, it is nobody's business on a screen a call-center agent
 * has open in front of a customer, and it belongs in the finance card behind
 * its own permission.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY UNIT PRICE IS USUALLY "—"
 * ─────────────────────────────────────────────────────────────────────────────
 * A PRIMARY line has no per-piece price. Its revenue is `primaryTotal`, one
 * number the marketer declared for the whole order, and the column is NULL for
 * it in the database (ck_items_price). Rendering "0.00" there instead of a dash
 * would be the single most confusing number on the page — it reads as "we sold
 * this for nothing".
 *
 * Up-sell and cross-sell lines ARE priced per piece, which is exactly when the
 * column earns its place, and Total = qty × price for those.
 *
 * 043 exception: the sole primary line of a single-product order carries a
 * DERIVED per-piece figure (`primaryUnitPrice` = primaryTotal ÷ qty). Both the
 * Unit price and Total cells show it, muted, so the row reconciles with the COD
 * in the Totals card. It still settles nothing — the order total is the truth.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT EACH ROW MAY DO, AND WHY DELETE IS SOMETIMES REFUSED
 * ─────────────────────────────────────────────────────────────────────────────
 *   primary     Up-sell · Cross-sell · Edit (QTY ONLY) · Delete
 *   up/cross    Edit (qty AND price) · Delete
 *   free gift   Edit (qty) · Delete
 *
 * The first two are CONDITIONAL. Up-sell renders only where a price for it
 * exists, and Cross-sell only where the product actually has cross-sell
 * products in this order's stock pool — the server answers both on the row
 * (`canUpsell` / `canCrossSell`). Since 035 BOTH sides can answer no: a
 * Services merchant who has set no up-sell price does not offer one, and a
 * drop-shipping country with no configured amounts has nothing to auto-price
 * with. The price itself is only EDITABLE here on drop-shipping — see
 * `priceEditable` on the row and EditLineDialog below.
 *
 * The last primary line CANNOT be deleted: an order with no primary line is not
 * an order, it is a basket of add-ons with nothing to add them to — and the
 * server would reject the up-sells hanging off it anyway. The button is disabled
 * with the reason in its tooltip rather than hidden, so the rule is discoverable
 * instead of mysterious.
 *
 * The whole section locks outside pending / processing / no-answer. Past that
 * the lines are the basis of a stock movement and a profit figure, and Reset —
 * which unwinds both — is the only way back.
 */

const KIND_TONE: Record<OrderItemKind, "neutral" | "info" | "success" | "warning"> = {
  primary: "neutral",
  up_sell: "info",
  cross_sell: "warning",
  free_gift: "success",
};

export function ProductsCard({
  order,
  onChanged,
}: {
  order: OrderDetail;
  onChanged: () => Promise<void> | void;
}) {
  const { t } = useI18n();
  const editable = order.can.editItems;
  // A Reset does not reopen an order QS already has the parcel of.
  const canReopen = order.can.resetOrder && !order.qsAwb;

  // The dialog-based picker: primary and free-gift are order-level (no source
  // row); cross-sell carries the ROW it was opened from, because cross-sell is
  // scoped per primary line, not per order — see OrderPickerService.
  const [picker, setPicker] = React.useState<
    | { kind: "primary" }
    | { kind: "free_gift" }
    | { kind: "cross_sell"; source: OrderItemRow }
    | null
  >(null);
  // Up-sell is NOT a product picker. It is more units of the SKU already on the
  // row the button lives on — the product is not a choice, it is the row
  // itself — so this only ever asks "how many".
  const [upselling, setUpselling] = React.useState<OrderItemRow | null>(null);
  const [editing, setEditing] = React.useState<OrderItemRow | null>(null);
  const [removing, setRemoving] = React.useState<OrderItemRow | null>(null);

  const primaryCount = order.items.filter((i) => i.kind === "primary").length;
  // Gift limit switched off (owner's call). The button shows only when this
  // order has at least one Free ON product to pick.
  const [canAddGift, setCanAddGift] = React.useState(false);
  React.useEffect(() => {
    if (!editable) return;
    let cancelled = false;
    fetchOrderPicker({ orderId: order.id, kind: "free_gift" })
      .then((r) => {
        if (!cancelled) setCanAddGift(r.items.length > 0);
      })
      .catch(() => {
        if (!cancelled) setCanAddGift(false);
      });
    return () => {
      cancelled = true;
    };
  }, [order.id, editable]);

  // const unitsOf = (kind: string): number =>
    // order.items
      // .filter((i) => i.kind === kind)
      // .reduce((sum, i) => sum + i.qty, 0);
  // const giftAllowance = Math.floor(unitsOf("up_sell") / 2);
  // const canAddGift = giftAllowance > unitsOf("free_gift");

  return (
    <>
      <Card
        title={t("orders.products")}
        actions={
          editable ? (
            <>
              {canAddGift && (
                // Matches the Free Gifts tile on Totals.
                <CardButton
                  tone="rose"
                  onClick={() => setPicker({ kind: "free_gift" })}
                  icon={<GiftIcon />}
                >
                  {t("orders.addGift")}
                </CardButton>
              )}
              {/* Neutral, matching the Primary tile on Totals. */}
              <CardButton onClick={() => setPicker({ kind: "primary" })} icon={<PlusIcon />}>
                {t("orders.addPrimary")}
              </CardButton>
            </>
          ) : (
            <Pill
              tone="warning"
              title={canReopen ? t("orders.itemsLockedHint") : undefined}
            >
              {canReopen
                ? t("orders.itemsLocked")
                : t("orders.itemsLockedPlain")}
            </Pill>
          )
        }
        bodyClassName="p-0"
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                <th className="whitespace-nowrap px-2.5 py-2 text-start font-semibold">{t("col.sku")}</th>
                <th className="whitespace-nowrap px-2.5 py-2 text-start font-semibold">{t("col.product")}</th>
                <th className="whitespace-nowrap px-2.5 py-2 text-end font-semibold">{t("orders.unitPrice")}</th>
                <th className="whitespace-nowrap px-2.5 py-2 text-end font-semibold">{t("col.qty")}</th>
                <th className="whitespace-nowrap px-2.5 py-2 text-end font-semibold">{t("col.total")}</th>
                <th className="whitespace-nowrap px-2.5 py-2 text-start font-semibold">{t("col.type")}</th>
                <th className="whitespace-nowrap px-2.5 py-2 text-end font-semibold">{t("col.actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {order.items.map((i) => (
                <ItemRow
                  key={i.id}
                  item={i}
                  currency={order.currencySymbol}
                  editable={editable}
                  canDelete={i.kind !== "primary" || primaryCount > 1}
                  onUpsell={() => setUpselling(i)}
                  onCrossSell={() => setPicker({ kind: "cross_sell", source: i })}
                  onEdit={() => setEditing(i)}
                  onRemove={() => setRemoving(i)}
                />
              ))}
              {order.items.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-10 text-center text-sm text-[var(--text-muted)]"
                  >
                    {t("orders.noItems")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {picker && (
        <ProductPickerDialog
          open
          kind={picker.kind}
          orderId={order.id}
          sourceSkuId={
            picker.kind === "cross_sell" ? picker.source.skuId : undefined
          }
          sourceLabel={
            picker.kind === "cross_sell"
              ? picker.source.titleEn || picker.source.titleAr
              : undefined
          }
          currency={order.currencySymbol}
          // Up-sell / cross-sell price is ALWAYS visible; it is editable only with
          // `orders.sellPrice.edit`, and never on Services (the merchant owns it).
          canEditPrice={order.can.editSellPrice && order.type === "drop_shipping"}
          // 043 — seed the COD from our calc ONLY on a MANUALLY built
          // drop-shipping order that has none yet. An order off an integration /
          // sheet / landing page arrives with its COD already set (primaryTotal
          // != "0.00"), and that number is the source's, not ours to compute.
          seedPrimaryTotal={
            picker.kind === "primary" &&
            order.type === "drop_shipping" &&
            order.money.primaryTotal === "0.00" &&
            order.can.editPrimaryTotal
          }
          onClose={() => setPicker(null)}
          onAdded={onChanged}
        />
      )}

      {upselling && (
        <UpsellQtyDialog
          orderId={order.id}
          item={upselling}
          currency={order.currencySymbol}
          // Price-per-piece is editable at add time on drop-shipping only —
          // there the stock and the margin are ours. On Services the merchant
          // owns the number and the server refuses an override anyway.
          priceEditable={order.can.editSellPrice && order.type === "drop_shipping"}
          onClose={() => setUpselling(null)}
          onAdded={onChanged}
        />
      )}

      {editing && (
        <EditLineDialog
          item={editing}
          currency={order.currencySymbol}
          orderId={order.id}
          // 043 — a primary line's per-piece price is the order total entered
          // per unit, so it rides on the SAME grant as the "Edit primary"
          // button on Totals.
          canEditPrimaryPrice={order.can.editPrimaryTotal}
          canEditSellPrice={order.can.editSellPrice}
          onClose={() => setEditing(null)}
          onSaved={onChanged}
        />
      )}

      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        t={t}
        title={t("orders.removeLine")}
        body={
          removing?.kind === "primary"
            ? t("orders.removePrimaryBody")
            : t("orders.removeLineBody")
        }
        confirmLabel={t("common.remove")}
        onConfirm={async () => {
          if (!removing) return;
          await removeOrderItem(removing.id);
          notify.success(t("orders.lineRemoved"));
          await onChanged();
        }}
      />
    </>
  );
}

/**
 * "How many extra?" — the entire up-sell interaction.
 *
 * ▲ THERE IS NO PRODUCT TO PICK.
 *
 * An up-sell is MORE UNITS of the exact SKU already on the primary row this
 * button lives on — that is what the word means on this page, and it is why
 * `OrderItemsService.addItem` requires the SKU to already be a primary line
 * before it will accept an up-sell for it. So the dialog shows the row's own
 * identity (read-only — it is not a choice) and asks for exactly one number.
 * Confirming calls `addOrderItem` with THAT skuId. Left blank, the server prices
 * it automatically from the SKU's tier (see order-items.service.ts). On
 * drop-shipping the operator MAY type a price per piece instead — validated by
 * the server on submit against `trader price + merchant profit + system fee` and
 * refused below it.
 *
 * A second "Up-sell" click on the same row is not a second line: the mutation
 * upserts on (orderId, skuId, kind) and increments the existing one, so three
 * clicks of "add 1" and one click of "add 3" land on the same total.
 */
function UpsellQtyDialog({
  orderId,
  item,
  currency,
  priceEditable,
  onClose,
  onAdded,
}: {
  orderId: string;
  item: OrderItemRow;
  currency: string;
  priceEditable: boolean;
  onClose: () => void;
  onAdded: () => Promise<void> | void;
}) {
  const { t, locale } = useI18n();
  const [qty, setQty] = React.useState(1);
  // Pre-filled with the price the server would use (stored platform price, else
  // the country auto-uplift). The operator edits it or leaves it; blank falls
  // back to the same auto-price server-side.
  const [price, setPrice] = React.useState(item.upsellPrice ?? "");
  const [busy, setBusy] = React.useState(false);

  const title =
    (locale === "ar" ? item.titleAr || item.titleEn : item.titleEn || item.titleAr) ||
    `#${item.productId}`;

  const submit = async (): Promise<void> => {
    setBusy(true);
    try {
      await addOrderItem({
        orderId,
        skuId: item.skuId,
        kind: "up_sell",
        qty,
        // Blank = let the server auto-price. A typed value is validated
        // server-side and rejected below the floor.
        unitPrice: priceEditable && price.trim() !== "" ? price : undefined,
      });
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
      open
      onClose={onClose}
      busy={busy}
      size="sm"
      title={t("orders.add.up_sell")}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button onClick={() => void submit()} loading={busy} disabled={qty < 1}>
            {t("common.add")}
          </Button>
        </div>
      }
    >
      <div className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-2.5">
        <span className="h-9 w-9 shrink-0 overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)]">
          {item.thumbnail && (
            <ImageZoom
              src={item.thumbnail}
              alt={item.skuCode}
              wrapperClassName="h-full w-full"
              className="h-full w-full object-cover"
            />
          )}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-[var(--text)]">{title}</p>
          <p className="text-[11px] text-[var(--text-muted)]">
            <Pill>{item.skuCode}</Pill>{" "}
            {t("orders.upsellCurrentQty", { n: item.qty })}
          </p>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
            {t("orders.upsellQtyLabel")}
          </span>
          <input
            data-autofocus
            type="number"
            min={1}
            value={qty}
            onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
            className="h-11 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-lg font-semibold tabular-nums text-[var(--text)]"
          />
        </label>

        {/* ALWAYS visible, auto-filled with the price the server would use.
            Editable only with `orders.sellPrice.edit` (and never on Services). */}
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
            {t("orders.unitPrice")} ({symbolLabel(currency)})
          </span>
          <input
            inputMode="decimal"
            value={price}
            readOnly={!priceEditable}
            disabled={!priceEditable}
            onChange={(e) => setPrice(e.target.value)}
            className="h-11 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-lg font-semibold tabular-nums text-[var(--text)] disabled:opacity-60"
          />
        </label>
      </div>
      {!priceEditable && (
        <p className="mt-2 text-[11px] text-[var(--text-muted)]">
          You do not have permission to change this price.
        </p>
      )}
    </Modal>
  );
}

function ItemRow({
  item,
  currency,
  editable,
  canDelete,
  onUpsell,
  onCrossSell,
  onEdit,
  onRemove,
}: {
  item: OrderItemRow;
  currency: string;
  editable: boolean;
  canDelete: boolean;
  onUpsell: () => void;
  onCrossSell: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { t, locale } = useI18n();
  const priced = item.unitPrice !== null;
  const title =
    (locale === "ar" ? item.titleAr || item.titleEn : item.titleEn || item.titleAr) ||
    `#${item.productId}`;

  return (
    <tr className="hover:bg-[var(--surface-muted)]/60">
      <td className="px-2.5 py-2.5">
        <Pill>{item.skuCode}</Pill>
      </td>
      <td className="px-2.5 py-2.5">
        <span className="flex items-center gap-2">
          {/* The thumbnail is part of the identity, not decoration: an agent
              matching a customer's description of "the blue one" reads the
              picture, not the SKU. */}
          <span className="h-9 w-9 shrink-0 overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-muted)]">
            {item.thumbnail && (
              <ImageZoom
                src={item.thumbnail}
                alt={title}
                wrapperClassName="h-full w-full"
                className="h-full w-full object-cover"
              />
            )}
          </span>
          <span className="min-w-0">
            <span
              className="block max-w-[240px] truncate text-[var(--text)]"
              title={title}
            >
              {title}
            </span>
            {item.variety && (
              <span className="block text-[11px] text-[var(--text-muted)]">
                {item.variety}
              </span>
            )}
          </span>
        </span>
      </td>
      <td className="px-2.5 py-2.5 text-end tabular-nums">
        {priced ? (
          formatMoney(item.unitPrice!, currency)
        ) : item.primaryUnitPrice ? (
          // 043 — DERIVED, not stored: primaryTotal ÷ qty at 1 decimal, so this
          // column agrees with the COD in the Totals card. Muted to read as a
          // reference, not a per-line price that settles.
          <span className="text-[var(--text-muted)]" title={t("orders.primaryUnitDerived")}>
            {formatMoney(item.primaryUnitPrice, currency)}
          </span>
        ) : (
          <Empty />
        )}
      </td>
      <td className="px-2.5 py-2.5 text-end tabular-nums">{item.qty}</td>
      <td className="px-2.5 py-2.5 text-end font-semibold tabular-nums">
        {priced ? (
          formatMoney(item.lineTotal, currency)
        ) : item.primaryUnitPrice ? (
          // 043 — DERIVED, not stored: matches the muted per-piece figure in the
          // Unit price column (primaryTotal ÷ qty, 1 dp) × qty, so this row's
          // Total agrees with the COD in the Totals card. Muted for the same
          // reason — it is a reference, not a number that settles here.
          <span
            className="font-normal text-[var(--text-muted)]"
            title={t("orders.primaryUnitDerived")}
          >
            {formatMoney(
              (Number(item.primaryUnitPrice) * item.qty).toFixed(2),
              currency,
            )}
          </span>
        ) : (
          <Empty />
        )}
      </td>
      <td className="px-2.5 py-2.5">
        <Pill tone={KIND_TONE[item.kind]}>{t(`orders.kind.${item.kind}`)}</Pill>
      </td>
      <td className="px-2.5 py-2.5">
        <div className="flex flex-nowrap items-center justify-end gap-1 whitespace-nowrap">
          {editable && item.kind === "primary" && (
            <>
              {/* ▲ HIDDEN, NOT DISABLED — the one place on this card where that
                  is the right call, and it is deliberate.

                  Everywhere else here a refused action is greyed out with its
                  reason in the tooltip, because a button that vanishes teaches
                  nobody why. This is different: there is no reason to teach.
                  "This account has not priced an up-sell for this variant" is
                  not a rule the agent can satisfy on the phone — it is
                  configuration that belongs to someone else, on another screen,
                  and surfacing it here would put an unfixable dead control in
                  front of somebody mid-call.

                  Both flags come from the SERVER (see OrdersService
                  .itemOfferability), computed from the same facts the picker
                  and the add mutation use. Deciding it here from the row's own
                  data is impossible anyway: whether a cross-sell link exists,
                  and whether this merchant priced it, are not on this row.

                  Same colours as the Up-sell / Cross-sell tiles on the Totals
                  card — these buttons are what feed them. */}
              {item.canUpsell && (
                <CardButton tone="sky" icon={<TrendIcon />} onClick={onUpsell}>
                  {t("orders.kind.up_sell")}
                </CardButton>
              )}
              {item.canCrossSell && (
                <CardButton
                  tone="emerald"
                  icon={<SwapIcon />}
                  onClick={onCrossSell}
                >
                  {t("orders.kind.cross_sell")}
                </CardButton>
              )}
            </>
          )}
          {editable && (
            <>
              <CardButton tone="violet" icon={<PenIcon />} onClick={onEdit}>
                {t("common.edit")}
              </CardButton>
              <CardButton
                tone="danger"
                icon={<TrashIcon />}
                onClick={onRemove}
                disabled={!canDelete}
                // Disabled with the reason attached, not hidden: a button that
                // vanishes teaches nobody why.
                title={canDelete ? undefined : t("orders.lastPrimary")}
              >
                {t("common.delete")}
              </CardButton>
            </>
          )}
          {!editable && <Empty />}
        </div>
      </td>
    </tr>
  );
}

/**
 * Edit one line.
 *
 * The PRICE field is rendered for up-sell and cross-sell, and — since 043 — for
 * the SOLE primary line of a drop-shipping order, where it edits the per-piece
 * primary price (`primaryTotal ÷ qty`). That box is only offered when the line
 * already carries a derived per-piece figure (`primaryUnitPrice`) AND the
 * caller holds `orders.primaryTotal.edit`; otherwise a primary line is
 * quantity-only, because with several primary lines one COD cannot be honestly
 * split per piece.
 */
function EditLineDialog({
  item,
  currency,
  orderId,
  canEditPrimaryPrice,
  canEditSellPrice,
  onClose,
  onSaved,
}: {
  item: OrderItemRow;
  currency: string;
  orderId: string;
  canEditPrimaryPrice: boolean;
  canEditSellPrice: boolean;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const { t } = useI18n();
  const priced = item.kind === "up_sell" || item.kind === "cross_sell";
  // A priced line is not automatically an EDITABLE one (035). On a Services
  // order the merchant set the number and the mutation refuses an override, so
  // the field is shown read-only with the reason rather than hidden — an agent
  // who cannot find the price box assumes the page is broken; one who can see
  // it greyed out with "set by the merchant" has an answer.
  const editablePrice = priced && item.priceEditable && canEditSellPrice;

  // 043 — the per-piece primary price. Only when the line already resolves to
  // one (sole primary, drop-shipping) and the user may move the order total.
  const primaryPriceEditable =
    item.kind === "primary" &&
    item.primaryUnitPrice != null &&
    canEditPrimaryPrice;

  const showPrice = priced || primaryPriceEditable;

  const [qty, setQty] = React.useState(item.qty);
  const [price, setPrice] = React.useState(
    item.unitPrice ?? item.primaryUnitPrice ?? "",
  );
  const [busy, setBusy] = React.useState(false);

  const save = async (): Promise<void> => {
    // Primary per-piece: validate ONCE here, on confirm — not live. Floor is
    // `cost + operation`; the server re-checks `total >= floor * qty` too.
    if (
      primaryPriceEditable &&
      item.primaryMinPrice != null &&
      price.trim() !== "" &&
      Number(price) < Number(item.primaryMinPrice)
    ) {
      notify.error(
        t("orders.primaryBelowMin", {
          v: formatMoney(item.primaryMinPrice, currency),
        }),
      );
      return;
    }
    setBusy(true);
    try {
      if (primaryPriceEditable) {
        // Quantity first (if it moved), then set the order total from the
        // confirmed per-piece price × the final qty — one number, the same one
        // the "Edit primary" button on Totals moves.
        if (qty !== item.qty) await updateOrderItem(item.id, { qty });
        await setOrderPrimaryTotal(
          orderId,
          (Number(price) * qty).toFixed(2),
        );
      } else {
        await updateOrderItem(item.id, {
          qty,
          // Not sent at all when it may not move. Sending the unchanged value
          // would trip the server's own refusal on a Services line and turn a
          // quantity edit into an error.
          unitPrice: editablePrice ? price : undefined,
        });
      }
      notify.success(t("orders.lineUpdated"));
      await onSaved();
      onClose();
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="sm"
      title={t("orders.editLine")}
      description={t(`orders.kind.${item.kind}`)}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            onClick={() => void save()}
            loading={busy}
            disabled={
              qty < 1 ||
              (editablePrice && price.trim() === "") ||
              (primaryPriceEditable && price.trim() === "")
            }
          >
            {t("common.save")}
          </Button>
        </div>
      }
    >
      <div className="flex flex-wrap gap-3">
        <label className="text-xs font-medium text-[var(--text-muted)]">
          {t("col.qty")}
          <input
            data-autofocus
            type="number"
            min={1}
            value={qty}
            onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
            className="mt-1 block h-10 w-28 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm tabular-nums text-[var(--text)]"
          />
        </label>
        {showPrice && (
          <label className="text-xs font-medium text-[var(--text-muted)]">
            {t("orders.unitPrice")} ({symbolLabel(currency)})
            <input
              inputMode="decimal"
              value={price}
              disabled={priced && !editablePrice}
              onChange={(e) => setPrice(e.target.value)}
              className="mt-1 block h-10 w-36 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm tabular-nums text-[var(--text)] disabled:opacity-60"
            />
          </label>
        )}
      </div>
      {priced && !editablePrice && (
        <p className="mt-3 text-[11px] text-[var(--text-muted)]">
          {item.priceEditable ? "You do not have permission to change this price." : t("orders.servicesPriceLocked")}
        </p>
      )}
      {!priced && !primaryPriceEditable && (
        <p className="mt-3 text-[11px] text-[var(--text-muted)]">
          {item.kind === "primary"
            ? t("orders.primaryNoPrice")
            : t("orders.giftNoPrice")}
        </p>
      )}
    </Modal>
  );
}

/** Same mark as the Up-sell tile on Totals — one glyph, one meaning, twice. */
function TrendIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
      <path
        d="m3 17 5-5 4 4 6-7M14 9h5v5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Same mark as the Cross-sell tile on Totals. */
function SwapIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
      <path
        d="M3 7h14m0 0-4-4m4 4-4 4M21 17H7m0 0 4 4m-4-4 4-4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PenIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
      <path
        d="M4 20h4L20 8l-4-4L4 16v4z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
      <path
        d="M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
      <path
        d="M12 5v14M5 12h14"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function GiftIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
      <path
        d="M20 12v9H4v-9M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
