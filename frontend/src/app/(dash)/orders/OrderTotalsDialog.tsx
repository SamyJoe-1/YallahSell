"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { TotalsCard } from "@/components/orders/TotalsCard";
import { fetchOrder, TYPE_LABEL, type OrderDetail } from "@/lib/api/orders";

/**
 * The order page's <TotalsCard> in a pop-up, opened from the list's total.
 * The card owns the buttons, the rules and the mutations; this file only owns
 * the fetch and the frame (same shape as <OrderProductManagerDialog>).
 */
export function OrderTotalsDialog({
  orderId,
  onClose,
  onChanged,
}: {
  orderId: string;
  onClose: () => void;
  /** Bump the queue so the row's total / profit reflect the edit. */
  onChanged: () => void;
}) {
  const { t } = useI18n();
  // Parent keys this by order id, so every open is a fresh mount.
  const [order, setOrder] = React.useState<OrderDetail | null>(null);
  const [failed, setFailed] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    fetchOrder(orderId)
      .then((o) => !cancelled && setOrder(o))
      .catch((e: Error) => !cancelled && setFailed(e.message));
    return () => {
      cancelled = true;
    };
  }, [orderId]);

  const reload = async (): Promise<void> => {
    try {
      setOrder(await fetchOrder(orderId));
      setFailed(null);
    } catch (e) {
      setFailed((e as Error).message);
      notify.error((e as Error).message);
    }
    onChanged();
  };

  return (
    <Modal
      open
      onClose={onClose}
      loading={!order && !failed}
      size="lg"
      title={order ? `#${order.id} · ${t("orders.totals")}` : t("common.loading")}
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

      {order && <TotalsCard order={order} onChanged={reload} />}
    </Modal>
  );
}
