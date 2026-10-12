"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { Check, Mail, MessageCircle, Phone, PhoneMissed, Send, User, X } from "lucide-react";
import { fetchOrder, type OrderDetail } from "@/lib/api/orders";

/**
 * The call history of an order — opened from the Calls widget in the quick view.
 *
 * Same timeline language as the status history: a rail, a coloured node per
 * attempt (the CHANNEL's icon, tinted by the RESULT), then channel, result,
 * date and the note. The caller's name rides `agentLabel`, which the server
 * nulls for the order's own merchant — so "By …" simply isn't there for them.
 * Reads the contacts already inside the order payload (latest 50): no request.
 */
type Result = "answered" | "no_answer" | "sent";

const SKIN: Record<Result, { node: string; text: string; chip: string }> = {
  answered: {
    node: "bg-emerald-500/15 text-emerald-500 ring-emerald-500/30",
    text: "text-emerald-500",
    chip: "bg-emerald-500/15 text-emerald-500",
  },
  no_answer: {
    node: "bg-red-500/15 text-red-500 ring-red-500/30",
    text: "text-red-500",
    chip: "bg-red-500/15 text-red-500",
  },
  sent: {
    node: "bg-amber-500/15 text-amber-500 ring-amber-500/30",
    text: "text-amber-500",
    chip: "bg-amber-500/15 text-amber-500",
  },
};

function channelIcon(channel: string, result: Result): React.ReactNode {
  const cls = "h-4 w-4";
  if (channel === "whatsapp") return <MessageCircle className={cls} />;
  if (channel === "email") return <Mail className={cls} />;
  return result === "no_answer" ? (
    <PhoneMissed className={cls} />
  ) : (
    <Phone className={cls} />
  );
}

function resultIcon(result: Result): React.ReactNode {
  const cls = "h-3 w-3";
  if (result === "answered") return <Check className={cls} strokeWidth={3} />;
  if (result === "sent") return <Send className={cls} strokeWidth={2.6} />;
  return <X className={cls} strokeWidth={3} />;
}

interface Props {
  open: boolean;
  order: OrderDetail;
  onClose: () => void;
}

/**
 * Same history, opened straight from the orders list (no quick view): the list
 * row carries no contacts, so fetch the order once — the same `fetchOrder` the
 * quick view uses, scope check included — and render the dialog on it. Mount it
 * only while open and key it by order id.
 */
export function OrderCallsHistoryById({
  orderId,
  onClose,
}: {
  orderId: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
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

  if (order) return <OrderCallsHistoryDialog open order={order} onClose={onClose} />;
  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      loading={!failed}
      title={`${t("callsHistory.title")} · #${orderId}`}
      footer={
        <Button size="sm" variant="outline" onClick={onClose}>
          {t("common.close")}
        </Button>
      }
    >
      {failed && <p className="text-xs text-danger">{failed}</p>}
    </Modal>
  );
}

export function OrderCallsHistoryDialog({ open, order, onClose }: Props) {
  const { t } = useI18n();
  const contacts = order.contacts ?? [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={`${t("callsHistory.title")} · #${order.id}`}
      footer={
        <Button size="sm" variant="outline" onClick={onClose}>
          {t("common.close")}
        </Button>
      }
    >
      {contacts.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--text-muted)]">
          {t("orders.noCallsYet")}
        </p>
      ) : (
        <ol className="max-h-[60vh] overflow-y-auto px-1.5">
          {contacts.map((c, i) => {
            const result = (c.result in SKIN ? c.result : "sent") as Result;
            const skin = SKIN[result];
            const last = i === contacts.length - 1;
            const d = new Date(c.occurredAt);
            return (
              <li key={c.id} className="grid grid-cols-[32px_1fr] gap-x-3">
                <span className="relative flex justify-center">
                  <span
                    className={cn(
                      "absolute w-px bg-[var(--border)]",
                      i === 0 ? "top-4" : "top-0",
                      last ? "h-4" : "bottom-0",
                    )}
                  />
                  <span
                    className={cn(
                      "relative flex h-8 w-8 items-center justify-center rounded-full ring-1",
                      skin.node,
                    )}
                  >
                    {channelIcon(c.channel, result)}
                  </span>
                </span>
                <div className={last ? "pb-1" : "pb-5"}>
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                    {t(`orders.channel.${c.channel}` as MessageKey)}
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        skin.chip,
                      )}
                    >
                      {resultIcon(result)}
                      {t(`orders.result.${result}` as MessageKey)}
                    </span>
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs tabular-nums text-[var(--text-body)]">
                    <time dateTime={c.occurredAt} suppressHydrationWarning>
                      {d.toLocaleDateString()} {d.toLocaleTimeString()}
                    </time>
                    {c.agentLabel && (
                      <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                        <User className="h-3 w-3" />
                        {t("statusFlow.by", { name: c.agentLabel })}
                      </span>
                    )}
                  </p>
                  {c.note && (
                    <p
                      className={cn(
                        "mt-1.5 whitespace-pre-wrap break-words rounded-[var(--radius-md)] border-s-2 bg-[var(--surface-muted)] px-2.5 py-1.5 text-xs text-[var(--text-body)]",
                        result === "answered"
                          ? "border-emerald-500"
                          : result === "no_answer"
                            ? "border-red-500"
                            : "border-amber-500",
                      )}
                    >
                      {c.note}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Modal>
  );
}
