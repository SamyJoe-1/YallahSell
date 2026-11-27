"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { symbolLabel } from "@/lib/currency";
import { notify } from "@/lib/notify";
import { CardButton } from "./ui";
import {
  formatMoney,
  requestOrderFinalTotal,
  setOrderFinalTotal,
  setOrderPrimaryTotal,
  type OrderDetail,
} from "@/lib/api/orders";

/**
 * The two total editors — "Primary" and "Final price" — as ONE component.
 *
 * Rendered by the order page's <TotalsCard> AND by the queue pop-up's
 * <MiniTotals>, so the buttons, the dialog, the permission rules and the
 * mutations are literally the same code in both places.
 *
 * Final price has two outcomes, decided by the server-computed capabilities:
 *   can.editFinalTotal     → "Save"           (setOrderFinalTotal, direct)
 *   can.requestFinalTotal  → "Send to Review" (requestOrderFinalTotal; a
 *                            supervisor approves / rejects it)
 */
export function TotalEditActions({
  order,
  onChanged,
}: {
  order: OrderDetail;
  onChanged: () => Promise<void> | void;
}) {
  const { t } = useI18n();
  const [editing, setEditing] = React.useState<"primary" | "final" | null>(null);
  const canFinal = order.can.editFinalTotal || order.can.requestFinalTotal;

  return (
    <>
      {order.can.editPrimaryTotal && (
        <CardButton tone="muted" icon={<PenIcon />} onClick={() => setEditing("primary")}>
          {t("orders.tile.primary")}
        </CardButton>
      )}
      {canFinal && (
        <CardButton tone="amber" icon={<PenIcon />} onClick={() => setEditing("final")}>
          {t("orders.tile.final")}
        </CardButton>
      )}
      {editing && (
        <TotalDialog
          kind={editing}
          order={order}
          onClose={() => setEditing(null)}
          onSaved={onChanged}
        />
      )}
    </>
  );
}

function TotalDialog({
  kind,
  order,
  onClose,
  onSaved,
}: {
  kind: "primary" | "final";
  order: OrderDetail;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const { t } = useI18n();
  const [value, setValue] = React.useState(
    kind === "primary" ? order.money.primaryTotal : (order.money.finalTotal ?? ""),
  );
  const [busy, setBusy] = React.useState(false);
  // A supervisor's grant always wins; the request path is the fallback.
  const review = kind === "final" && !order.can.editFinalTotal;

  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      if (kind === "primary") {
        await setOrderPrimaryTotal(order.id, value.trim());
      } else if (review) {
        if (value.trim() === "") throw new Error(t("orders.finalRequest.required"));
        await requestOrderFinalTotal(order.id, value.trim());
      } else {
        // An empty box CLEARS the override rather than storing zero — "the
        // customer pays the order total" is a real answer and the only way back
        // from a mistaken override.
        await setOrderFinalTotal(order.id, value.trim() === "" ? null : value.trim());
      }
      notify.success(
        review ? t("orders.finalRequest.sent") : t("orders.totalUpdated"),
      );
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
      title={kind === "primary" ? t("orders.editPrimary") : t("orders.editFinal")}
      description={
        kind === "primary"
          ? t("orders.editPrimaryHint")
          : review
            ? t("orders.finalRequest.hint")
            : t("orders.editFinalHint")
      }
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button onClick={() => void save()} loading={busy}>
            {review ? t("orders.finalRequest.send") : t("common.save")}
          </Button>
        </div>
      }
    >
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
          {symbolLabel(order.currencySymbol)}
        </span>
        <input
          data-autofocus
          inputMode="decimal"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={kind === "final" ? order.money.grandTotal : undefined}
          className="h-11 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-lg font-semibold tabular-nums text-[var(--text)]"
        />
      </label>
      {kind === "final" && (
        <p className="mt-2 text-[11px] text-[var(--text-muted)]">
          {t("orders.finalFloor", {
            min: formatMoney(order.money.primaryTotal, order.currencySymbol),
          })}
        </p>
      )}
    </Modal>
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
