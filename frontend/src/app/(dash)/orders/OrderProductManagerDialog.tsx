"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { ProductsCard } from "@/components/orders/ProductsCard";
import { fetchOrder, TYPE_LABEL, type OrderDetail } from "@/lib/api/orders";

/**
 * "Product Manager" — the order-view page's Products section, in a pop-up.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * IT REUSES <ProductsCard> VERBATIM — IT DOES NOT RE-DRAW IT
 * ─────────────────────────────────────────────────────────────────────────────
 * The one card `/orders/[id]` renders for its Products section is rendered here
 * too, with the same `order` shape and the same `onChanged` contract. Add
 * primary / gift, up-sell, cross-sell, edit line, remove line — every button and
 * every child dialog is the component's own, so the rules and the mutations can
 * never drift from the full page. This file only owns the fetch and the frame.
 *
 * Gated by the queue's row action on `orders.items.edit` — the exact grant the
 * item mutations require server-side — so a merchant never sees the entry point,
 * and `ProductsCard` itself still greys everything out from `order.can.editItems`
 * (permission × order state) if it is ever reached read-only.
 */
interface Props {
  open: boolean;
  orderId: string | null;
  onClose: () => void;
  /** Bump the queue so the row's product / total cells reflect the edits. */
  onChanged: () => void;
}

export function OrderProductManagerDialog({
  open,
  orderId,
  onClose,
  onChanged,
}: Props) {
  const { t } = useI18n();
  // Parent keys this by order id, so every open is a fresh mount — initial
  // state IS the reset state and the effect only fetches.
  const [order, setOrder] = React.useState<OrderDetail | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [failed, setFailed] = React.useState<string | null>(null);

  const reload = React.useCallback(async (): Promise<void> => {
    if (!orderId) return;
    try {
      setOrder(await fetchOrder(orderId));
      setFailed(null);
    } catch (e) {
      setFailed((e as Error).message);
      notify.error((e as Error).message);
    }
    // Every line edit moves a total and (past pending) a stock figure — keep the
    // queue row honest.
    onChanged();
  }, [orderId, onChanged]);

  React.useEffect(() => {
    if (!open || !orderId) return;
    let cancelled = false;
    fetchOrder(orderId)
      .then((o) => !cancelled && setOrder(o))
      .catch((e: Error) => !cancelled && setFailed(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, orderId]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      loading={loading}
      size="xl"
      title={order ? `#${order.id} · ${t("orders.productManager")}` : t("common.loading")}
      description={order ? TYPE_LABEL[order.type] : undefined}
      footer={
        <Button size="sm" variant="outline" onClick={onClose}>
          {t("common.close")}
        </Button>
      }
    >
      {failed && (
        <p className="rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
          {failed}
        </p>
      )}

      {order && <ProductsCard order={order} onChanged={reload} />}
    </Modal>
  );
}
