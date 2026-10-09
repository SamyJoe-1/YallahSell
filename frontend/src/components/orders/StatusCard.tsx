"use client";

import * as React from "react";
import { Select } from "@/components/ui/Select";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DatePicker } from "@/components/ui/DatePicker";
import { Pill } from "@/components/table/cells";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/cn";
import { Avatar, Card, CardButton, RelativeTime } from "./ui";
import { Button } from "@/components/ui/Button";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { STATUS_ICON } from "@/app/(dash)/orders/OrderStatusBadge";
import {
  advanceOrderDispatch,
  backToPending,
  fetchCancelReasons,
  resetOrder,
  transitionOrder,
  type DispatchStage,
  type OrderActivityRow,
  type OrderDetail,
  type OrderStatus,
} from "@/lib/api/orders";

/**
 * Status management.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * SELECTING IS NOT DOING. EVERY MOVE IS CONFIRMED
 * ═════════════════════════════════════════════════════════════════════════════
 * Clicking a status chip SELECTS it and nothing else. A separate Apply button
 * opens a confirmation naming the consequence, and only that commits.
 *
 * That is not ceremony. Confirming an order deducts stock and settles money;
 * cancelling is terminal, billable, and where fraud hides. A single misplaced
 * click on a dense screen must not be able to move inventory — and "click the
 * status, it just happens" is exactly the design that lets it.
 *
 * The same rule applies to BOTH secondary actions. "Back to Pending" and
 * "Reset" go through the shared ConfirmDialog like everything else in the
 * dashboard — a `window.confirm` here would be the one unstyled, unbranded,
 * untranslatable dialog in the whole product.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE OPTIONS COME FROM THE SERVER
 * ═════════════════════════════════════════════════════════════════════════════
 * `nextStatuses` is the state machine's own answer for THIS order and THIS
 * type. There is no transition table in this file, deliberately: two copies of
 * one drift, and the copy in the browser is the one that offers an illegal move
 * and then eats a 409.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * A REASON IS ASKED FOR ONLY WHEN IT IS REQUIRED
 * ═════════════════════════════════════════════════════════════════════════════
 * Cancelled and Returned need one; nothing else does. The picker therefore
 * appears when one of those two is selected and is absent otherwise — a
 * permanently visible "reason" field on an order nobody is cancelling is a
 * field every agent learns to skip, and then misses on the day it matters.
 */

/** Per-status colour. The status is the loudest thing on the page, by design. */
const SKIN: Record<OrderStatus, { on: string; off: string; dot: string }> = {
  pending: {
    on: "border-slate-500 bg-slate-500 text-white",
    off: "border-slate-500/40 text-slate-600 dark:text-slate-300 hover:bg-slate-500/10",
    dot: "bg-slate-500",
  },
  processing: {
    on: "border-sky-500 bg-sky-500 text-white",
    off: "border-sky-500/40 text-sky-600 dark:text-sky-300 hover:bg-sky-500/10",
    dot: "bg-sky-500",
  },
  no_answer: {
    on: "border-amber-500 bg-amber-500 text-white",
    off: "border-amber-500/40 text-amber-600 dark:text-amber-300 hover:bg-amber-500/10",
    dot: "bg-amber-500",
  },
  duplicated: {
    on: "border-zinc-500 bg-zinc-500 text-white",
    off: "border-zinc-500/40 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-500/10",
    dot: "bg-zinc-500",
  },
  cancelled: {
    on: "border-red-600 bg-red-600 text-white",
    off: "border-red-600/40 text-red-600 dark:text-red-300 hover:bg-red-600/10",
    dot: "bg-red-600",
  },
  confirmed: {
    on: "border-emerald-600 bg-emerald-600 text-white",
    off: "border-emerald-600/40 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-600/10",
    dot: "bg-emerald-600",
  },
  wfd: {
    on: "border-indigo-500 bg-indigo-500 text-white",
    off: "border-indigo-500/40 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/10",
    dot: "bg-indigo-500",
  },
  dip: {
    on: "border-violet-500 bg-violet-500 text-white",
    off: "border-violet-500/40 text-violet-600 dark:text-violet-300 hover:bg-violet-500/10",
    dot: "bg-violet-500",
  },
  delivered: {
    on: "border-green-600 bg-green-600 text-white",
    off: "border-green-600/40 text-green-600 dark:text-green-300 hover:bg-green-600/10",
    dot: "bg-green-600",
  },
  returned: {
    on: "border-rose-600 bg-rose-600 text-white",
    off: "border-rose-600/40 text-rose-600 dark:text-rose-300 hover:bg-rose-600/10",
    dot: "bg-rose-600",
  },
  delayed: {
    on: "border-orange-500 bg-orange-500 text-white",
    off: "border-orange-500/40 text-orange-600 dark:text-orange-300 hover:bg-orange-500/10",
    dot: "bg-orange-500",
  },
};

/** The two that cannot be entered without saying why. */
const NEEDS_REASON: OrderStatus[] = ["cancelled", "returned"];

/** The one that cannot be entered without a call-back date. */
const NEEDS_DELAYED_TO: OrderStatus[] = ["delayed"];

export function StatusCard({
  order,
  activity,
  onChanged,
}: {
  order: OrderDetail;
  activity: OrderActivityRow[];
  onChanged: () => Promise<void> | void;
}) {
  const { t } = useI18n();
  const router = useAppRouter();

  const [picked, setPicked] = React.useState<OrderStatus | null>(null);
  const [reasonId, setReasonId] = React.useState<number | "">("");
  const [delayedTo, setDelayedTo] = React.useState<string | undefined>(undefined);
  const [reasons, setReasons] = React.useState<
    Array<{ id: number; content: string }>
  >([]);
  const [confirming, setConfirming] = React.useState<
    "apply" | "back" | "reset" | null
  >(null);
  const [dispatchBusy, setDispatchBusy] = React.useState(false);

  // Loaded once, cached server-side at the reference tier. Fetched even when no
  // cancellable status is on offer, because it is ~30 rows and fetching it at
  // the moment of selection would put a spinner inside the decision.
  React.useEffect(() => {
    fetchCancelReasons().then(setReasons).catch(() => setReasons([]));
  }, []);

  // NOTE no "clear the selection when the status changes" effect. The page keys
  // this component on `status:epoch`, so a status that actually moved remounts
  // it — which is the same outcome with none of the cascading-render cost, and
  // it also clears the reason picker for free.

  const needsReason = picked !== null && NEEDS_REASON.includes(picked);
  const needsDelayedTo = picked !== null && NEEDS_DELAYED_TO.includes(picked);
  const blocked =
    (needsReason && reasonId === "") || (needsDelayedTo && !delayedTo);

  /** The last STATUS event — not the last activity of any kind. */
  const lastMove = activity.find((a) => a.action === "order.status_changed");

  const apply = async (): Promise<void> => {
    if (!picked) return;
    const warnings = await transitionOrder(
      order.id,
      picked,
      needsReason ? Number(reasonId) : undefined,
      needsDelayedTo ? delayedTo : undefined,
    );
    notify.success(t("orders.statusChanged"));
    // The move SUCCEEDED and left one or more SKUs nearly empty. Shown as a
    // second, non-blocking notice rather than folded into the success line:
    // "it worked" and "you are about to run out of BLU-M" are two facts, and
    // the operator needs to act on only one of them.
    for (const w of warnings) {
      notify.warning(
        w.remaining === 0
          ? `${w.skuCode} is now out of stock.`
          : `${w.skuCode} is down to ${w.remaining} unit${w.remaining === 1 ? "" : "s"}.`,
      );
    }
    await onChanged();
  };

  /**
   * Dispatch sub-stage — a warehouse progress marker under `wfd`, logistic
   * orders only. It moves no stock and no money, so unlike a status change it
   * commits on the click with no confirmation. `nextDispatchStages` is the
   * server's own answer for this order; there is no ladder in this file.
   */
  const moveDispatch = async (to: DispatchStage): Promise<void> => {
    if (dispatchBusy) return;
    setDispatchBusy(true);
    try {
      await advanceOrderDispatch(order.id, to);
      notify.success(t("orders.dispatchMoved"));
      await onChanged();
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setDispatchBusy(false);
    }
  };

  return (
    <>
      <Card
        title={t("orders.status")}
        actions={
          <div className="flex items-center gap-2">
            <Pill tone={order.status === "cancelled" || order.status === "returned" ? "danger" : "info"}>
              {/* In DIP with a carrier status the ONE widget reads "DIP - <status>". */}
              {order.status === "dip" && order.qsSubstatus
                ? `DIP - ${order.qsSubstatus}`
                : t(order.statusLabelKey)}
            </Pill>
            {/* The reason sits BESIDE the current status, which is where the
                question "why is this cancelled?" is actually asked. */}
            {order.cancelReason && (
              <span className="text-[11px] text-danger" title={order.cancelReason}>
                {order.cancelReason}
              </span>
            )}
            {order.status === "delayed" && order.delayedTo && (
              <span className="text-[11px] text-orange-600 dark:text-orange-300">
                {t("orders.delayedToBadge", {
                  date: new Date(order.delayedTo).toLocaleDateString(),
                })}
              </span>
            )}
            {/* Only when a parcel exists to track. Deliberately small. */}
            {order.status === "dip" && order.qsAwb && (
              <Button
                size="sm"
                variant="warning"
                className="h-6 px-2 text-[11px]"
                onClick={() =>
                  router.push(`/shipment-tracking?awb=${encodeURIComponent(order.qsAwb!)}`)
                }
              >
                {t("orders.tracking")}
              </Button>
            )}
          </div>
        }
      >
        {order.nextStatuses.length === 0 ? (
          <p className="py-4 text-center text-sm text-[var(--text-muted)]">
            {t("orders.terminal")}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {order.nextStatuses.map((s) => {
              const on = picked === s;
              const skin = SKIN[s];
              const StatusIcon = STATUS_ICON[s];
              const allowed =
                s === "cancelled" ? order.can.cancelOrder : order.can.advanceStatus;
              return (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={!allowed}
                  onClick={() => setPicked(on ? null : s)}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-[var(--radius-md)] border-2 px-4 py-2.5",
                    "text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-40",
                    on ? skin.on : cn("bg-transparent", skin.off),
                  )}
                >
                  {/* Fixed 1rem box in BOTH states so checking / unchecking
                      never changes the chip's height. Unselected shows the
                      status' own glyph — the same one the queue's Status cell
                      uses; selected swaps to a plain check on a tinted disc. */}
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex h-4 w-4 items-center justify-center rounded-full",
                      on && "bg-white/25",
                    )}
                  >
                    {on ? (
                      <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none">
                        <path
                          d="m5 13 4 4L19 7"
                          stroke="currentColor"
                          strokeWidth="3.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    ) : (
                      <StatusIcon className="h-3 w-3" />
                    )}
                  </span>
                  {t(`status.${s}` as MessageKey)}
                </button>
              );
            })}
          </div>
        )}

        {needsReason && (
          <div className="mt-3">
            <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
              {t("orders.reason")}
            </span>
            <Select
              placeholder={t("orders.pickReason")}
              value={
                reasonId === ""
                  ? null
                  : {
                      value: String(reasonId),
                      label: reasons.find((r) => r.id === reasonId)?.content ?? "",
                    }
              }
              onChange={(o) => setReasonId(o ? Number(o.value) : "")}
              options={reasons.map((r) => ({
                value: String(r.id),
                label: r.content,
              }))}
            />
          </div>
        )}

        {needsDelayedTo && (
          <div className="mt-3">
            <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
              {t("orders.delayedTo")}
            </span>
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

        {picked && (
          <div className="mt-3">
            <CardButton
              tone={picked === "cancelled" || picked === "returned" ? "danger" : "primary"}
              onClick={() => setConfirming("apply")}
              disabled={blocked}
              title={blocked ? t("orders.pickReason") : undefined}
            >
              {t("orders.applyStatus", { status: t(`status.${picked}` as MessageKey) })}
            </CardButton>
          </div>
        )}

        {/* Dispatch sub-stage. Shown whenever the order carries one (logistic +
            wfd); the forward buttons appear only with orders.dispatch.advance.
            It is a label under the status, not another status — no confirm. */}
        {order.dispatchStage && (
          <div className="mt-4 border-t border-[var(--border)] pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                {t("orders.dispatchStage")}
              </span>
              <Pill tone="info">
                {t(`status.dispatch.${order.dispatchStage}` as MessageKey)}
              </Pill>
              {order.can.advanceDispatch &&
                order.nextDispatchStages.map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={dispatchBusy}
                    onClick={() => moveDispatch(s)}
                    className={cn(
                      "inline-flex h-8 items-center gap-2 rounded-[var(--radius-md)] border-2 px-3",
                      "text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40",
                      SKIN.wfd.off,
                    )}
                  >
                    <span className={cn("h-2 w-2 rounded-full", SKIN.wfd.dot)} />
                    {t("orders.dispatchAdvanceTo", {
                      stage: t(`status.dispatch.${s}` as MessageKey),
                    })}
                  </button>
                ))}
            </div>
          </div>
        )}

        {/* Secondary actions. Both confirmed, both branded — see the header. */}
        {(order.can.backToPending || order.can.resetOrder) && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
            {order.can.backToPending && (
              <button
                type="button"
                onClick={() => setConfirming("back")}
                className={cn(
                  "inline-flex h-8 items-center gap-2 rounded-[var(--radius-md)] border-2 px-3 text-xs font-semibold transition",
                  // Deliberately wearing Pending's own colour: the button's job
                  // is to say where the order is going.
                  SKIN.pending.off,
                )}
              >
                <span className={cn("h-2 w-2 rounded-full", SKIN.pending.dot)} />
                {t("orders.backToPending")}
              </button>
            )}
            {order.can.resetOrder && (
              <CardButton
                tone="danger"
                onClick={() => setConfirming("reset")}
                title={t("orders.resetHint")}
              >
                {t("orders.reset")}
              </CardButton>
            )}
          </div>
        )}

        {/* Who moved it last, and when. Status history only — the full timeline
            is its own card, and mixing the two makes neither answerable. */}
        {lastMove && (
          <div className="mt-3 flex items-center gap-2 border-t border-[var(--border)] pt-3 text-xs text-[var(--text-muted)]">
            <Avatar name={lastMove.actorLabel} size={22} />
            <span className="min-w-0 truncate">
              {lastMove.summary ?? t("orders.statusChanged")}
            </span>
            <span className="ms-auto whitespace-nowrap">
              <RelativeTime value={lastMove.occurredAt} />
            </span>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={confirming === "apply"}
        onClose={() => setConfirming(null)}
        t={t}
        tone={picked === "cancelled" || picked === "returned" ? "danger" : "default"}
        title={t("orders.confirmStatusTitle")}
        body={
          picked
            ? t(`orders.confirmStatus.${picked}` as MessageKey)
            : ""
        }
        confirmLabel={t("common.confirm")}
        onConfirm={apply}
      />

      <ConfirmDialog
        open={confirming === "back"}
        onClose={() => setConfirming(null)}
        t={t}
        tone="default"
        title={t("orders.backToPending")}
        body={t("orders.backToPendingBody")}
        confirmLabel={t("common.confirm")}
        onConfirm={async () => {
          await backToPending(order.id);
          notify.success(t("orders.sentBack"));
          await onChanged();
        }}
      />

      <ConfirmDialog
        open={confirming === "reset"}
        onClose={() => setConfirming(null)}
        t={t}
        title={t("orders.reset")}
        body={t("orders.resetConfirm")}
        confirmLabel={t("orders.reset")}
        onConfirm={async () => {
          await resetOrder(order.id);
          notify.success(t("orders.resetDone"));
          await onChanged();
        }}
      />
    </>
  );
}
