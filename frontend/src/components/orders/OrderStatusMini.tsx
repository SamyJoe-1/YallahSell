"use client";

import * as React from "react";
import { Select } from "@/components/ui/Select";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DatePicker } from "@/components/ui/DatePicker";
import { Pill } from "@/components/table/cells";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { CardButton } from "./ui";
import {
  fetchCancelReasons,
  transitionOrder,
  STATUS_KEY,
  type OrderDetail,
  type OrderStatus,
} from "@/lib/api/orders";

/**
 * The status switch, SHRUNK for the queue's View pop-up.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * SAME MOVE, SMALLER LOOK — NOT A SECOND STATE MACHINE
 * ═════════════════════════════════════════════════════════════════════════════
 * The full page's <StatusCard> is a row of big coloured chips because that is
 * the screen an agent works all day. The pop-up is not: it exists so the queue
 * can be cleared without opening each order, and it must not grow a card that
 * tall. So this is ONE line — a picker plus an Apply button — and nothing else.
 *
 * What it does NOT change from <StatusCard>:
 *   • the options are `order.nextStatuses` (the server's own answer for THIS
 *     order and type) filtered by `order.can` — never a table in this file;
 *   • `cancelled` / `returned` still require a reason, and the picker for it
 *     appears only when one of those two is chosen;
 *   • every move goes through the shared <ConfirmDialog> naming the
 *     consequence — a misclick here still moves stock and settles money, and
 *     the confirm is the guard. "Compact" is the layout, not the safety.
 *
 * Anything richer than a status change (calls, line edits, the activity feed)
 * stays on `/orders/[id]`. This widget is deliberately the whole of what the
 * pop-up can do to an order.
 */

const NEEDS_REASON: OrderStatus[] = ["cancelled", "returned"];
const NEEDS_DELAYED_TO: OrderStatus[] = ["delayed"];

export function OrderStatusMini({
  order,
  onChanged,
}: {
  order: OrderDetail;
  onChanged: () => Promise<void> | void;
}) {
  const { t } = useI18n();

  const [picked, setPicked] = React.useState<OrderStatus | "">("");
  const [reasonId, setReasonId] = React.useState<number | "">("");
  const [delayedTo, setDelayedTo] = React.useState<string | undefined>(undefined);
  const [reasons, setReasons] = React.useState<
    Array<{ id: number; content: string }>
  >([]);
  const [confirming, setConfirming] = React.useState(false);

  React.useEffect(() => {
    fetchCancelReasons()
      .then(setReasons)
      .catch(() => setReasons([]));
  }, []);

  // The server's legal edges, minus the ones this caller may not take. `cancel`
  // has its own grant; everything else rides `advanceStatus`.
  const options = order.nextStatuses.filter((s) =>
    s === "cancelled" ? order.can.cancelOrder : order.can.advanceStatus,
  );

  const isTerminal = order.nextStatuses.length === 0;
  const needsReason = picked !== "" && NEEDS_REASON.includes(picked);
  const needsDelayedTo = picked !== "" && NEEDS_DELAYED_TO.includes(picked);
  const blocked =
    picked === "" ||
    (needsReason && reasonId === "") ||
    (needsDelayedTo && !delayedTo);
  const danger = picked === "cancelled" || picked === "returned";

  const apply = async (): Promise<void> => {
    if (picked === "") return;
    const warnings = await transitionOrder(
      order.id,
      picked,
      needsReason ? Number(reasonId) : undefined,
      needsDelayedTo ? delayedTo : undefined,
    );
    notify.success(t("orders.statusChanged"));
    // Same non-blocking low-stock notice the full page raises after a move.
    for (const w of warnings) {
      notify.warning(
        w.remaining === 0
          ? `${w.skuCode} is now out of stock.`
          : `${w.skuCode} is down to ${w.remaining} unit${w.remaining === 1 ? "" : "s"}.`,
      );
    }
    setPicked("");
    setReasonId("");
    setDelayedTo(undefined);
    await onChanged();
  };

  return (
    <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-2">
        <h3 className="text-sm font-semibold text-[var(--text-strong)]">
          {t("orders.status")}
        </h3>
        <span className="flex items-center gap-2">
          <Pill tone={danger || order.status === "cancelled" || order.status === "returned" ? "danger" : "info"}>
            {/* In DIP with a carrier status the ONE widget reads "DIP - <status>" —
                not the translated name ("In Transit" on a logistic order). */}
            {order.status === "dip" && order.qsSubstatus
              ? `DIP - ${order.qsSubstatus}`
              : t(order.statusLabelKey)}
          </Pill>
          {order.status === "delayed" && order.delayedTo && (
            <span className="text-[11px] text-orange-600 dark:text-orange-300">
              {t("orders.delayedToBadge", {
                date: new Date(order.delayedTo).toLocaleDateString(),
              })}
            </span>
          )}
        </span>
      </div>

      <div className="flex flex-wrap items-end gap-2 p-3">
        {isTerminal || options.length === 0 ? (
          <p className="py-1 text-xs text-[var(--text-muted)]">
            {t("orders.terminal")}
          </p>
        ) : (
          <>
            <div className="min-w-[170px] flex-1">
              <Select
                placeholder={t("orders.status")}
                menuPlacement="top"
                value={
                  picked === ""
                    ? null
                    : { value: picked, label: t(STATUS_KEY[picked]) }
                }
                onChange={(o) =>
                  setPicked(
                    ((o as { value: string } | null)?.value ?? "") as
                      | OrderStatus
                      | "",
                  )
                }
                options={options.map((s) => ({
                  value: s,
                  label: t(STATUS_KEY[s] as MessageKey),
                }))}
              />
            </div>

            {needsReason && (
              <div className="min-w-[170px] flex-1">
                <Select
                  placeholder={t("orders.pickReason")}
                  value={
                    reasonId === ""
                      ? null
                      : {
                          value: String(reasonId),
                          label:
                            reasons.find((r) => r.id === reasonId)?.content ?? "",
                        }
                  }
                  onChange={(o) =>
                    setReasonId(
                      o ? Number((o as { value: string }).value) : "",
                    )
                  }
                  options={reasons.map((r) => ({
                    value: String(r.id),
                    label: r.content,
                  }))}
                />
              </div>
            )}

            {needsDelayedTo && (
              <div className="min-w-[170px] flex-1">
                <DatePicker
                  mode="date"
                  value={delayedTo}
                  onChange={setDelayedTo}
                  placeholder={t("orders.pickDelayedTo")}
                  aria-label={t("orders.delayedTo")}
                  min={new Date().toISOString().slice(0, 10)}
                />
              </div>
            )}

            <CardButton
              tone={danger ? "danger" : "primary"}
              disabled={blocked}
              title={
                blocked && needsReason
                  ? t("orders.pickReason")
                  : blocked && needsDelayedTo
                    ? t("orders.pickDelayedTo")
                    : undefined
              }
              onClick={() => setConfirming(true)}
            >
              {t("orders.applyStatus", {
                status: picked === "" ? "" : t(STATUS_KEY[picked] as MessageKey),
              })}
            </CardButton>
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        t={t}
        tone={danger ? "danger" : "default"}
        title={t("orders.confirmStatusTitle")}
        body={
          picked === ""
            ? ""
            : t(`orders.confirmStatus.${picked}` as MessageKey)
        }
        confirmLabel={t("common.confirm")}
        onConfirm={apply}
      />
    </div>
  );
}
