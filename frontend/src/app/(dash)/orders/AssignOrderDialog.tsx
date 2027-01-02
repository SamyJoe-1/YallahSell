"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import {
  assignOrders,
  fetchOrderAgents,
  type OrderAgentOption,
} from "@/lib/api/orders";

/**
 * Set (or clear) the OPERATOR of one or more orders — the `agent_id` column.
 *
 * One dialog for the row action and the bulk action: both hand it a list of
 * ids, and the copy adapts. The agent list is the server's cached
 * operations-role directory (`orderAgents`), so this never renders a picker of
 * people the mutation would then reject.
 *
 * The whole control is behind `orders.viewAll` at the call site — a caller
 * without it never sees the button that opens this.
 */
interface Props {
  open: boolean;
  /** Orders to (re)assign. Empty renders nothing actionable. */
  orderIds: string[];
  onClose: () => void;
  /** Fired after a successful assign/clear so the list can refetch. */
  onDone: () => void;
}

export function AssignOrderDialog({ open, orderIds, onClose, onDone }: Props) {
  const { t } = useI18n();
  // The parent keys this component by the selection, so every open is a fresh
  // mount: initial state is the reset state, and the effect only fetches.
  const [agents, setAgents] = React.useState<OrderAgentOption[]>([]);
  const [agentId, setAgentId] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);

  /**
   * GATED ON `open`, not on mount. This dialog is rendered UNCONDITIONALLY by
   * the orders page (only `open` hides it), so an unkeyed `[]` effect fired
   * `orderAgents` on every single load of `/orders` — for everybody. That query
   * needs `orders.viewAll`, so every merchant landing on their own order list
   * got a 403 and the "You do not have access to this resource" toast, on a
   * dialog they can never even open (the Assign action is itself behind
   * `orders.viewAll`).
   *
   * Same shape as OrderDeleteDialog, which had it right: fetch when the dialog
   * is actually opened, not when the page mounts.
   */
  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    fetchOrderAgents()
      .then((list) => !cancelled && setAgents(list))
      .catch((e: Error) => !cancelled && notify.error(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open]);

  const count = orderIds.length;
  const countLabel =
    count === 1 ? t("orders.oneOrder") : t("orders.nOrders", { n: count });

  const submit = (clear: boolean): void => {
    if (!clear && !agentId) return;
    setBusy(true);
    assignOrders(orderIds, clear ? null : agentId)
      .then((n) => {
        if (n > 0) {
          notify.success(
            clear
              ? t("orders.assignCleared", { n })
              : t("orders.assignDone", { n }),
          );
        }
        // Confirmed and later orders keep their agent; the server skips them.
        if (n < count) notify.warning(t("orders.assignLocked", { n: count - n }));
        onDone();
        onClose();
      })
      .catch((e: Error) => notify.error(e.message))
      .finally(() => setBusy(false));
  };

  const selected =
    agents.find((a) => a.id === agentId) ?? null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      loading={loading}
      title={t("orders.assignTitle")}
      description={t("orders.assignBody", { n: countLabel })}
      footer={
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={busy}
          >
            {t("common.cancel")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => submit(true)}
            disabled={busy}
          >
            {t("orders.assignClear")}
          </Button>
          <Button
            size="sm"
            onClick={() => submit(false)}
            disabled={busy || !agentId}
          >
            {t("orders.assign")}
          </Button>
        </>
      }
    >
      {!loading && agents.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">
          {t("orders.assignNone")}
        </p>
      ) : (
        <Select
          autoFocus
          isSearchable
          placeholder={t("orders.assignPick")}
          value={
            selected ? { value: selected.id, label: selected.label } : null
          }
          onChange={(o) =>
            setAgentId((o as { value: string } | null)?.value ?? null)
          }
          options={agents.map((a) => ({ value: a.id, label: a.label }))}
        />
      )}
    </Modal>
  );
}
