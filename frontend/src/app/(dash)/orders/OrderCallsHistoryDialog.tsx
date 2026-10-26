"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import {
  AlertTriangle,
  Ban,
  CalendarClock,
  Check,
  CheckCircle2,
  Headset,
  Mail,
  MapPinOff,
  MessageCircle,
  PackagePlus,
  Phone,
  PhoneMissed,
  Send,
  Truck,
  Undo2,
  User,
  Warehouse,
  X,
  type LucideIcon,
} from "lucide-react";
import { fetchOrder, type OrderDetail } from "@/lib/api/orders";
import { fetchShipmentTracking, type TrackingEvent } from "@/lib/api/tracking";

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

type Tab = "call" | "logistic";

function Pill({
  active,
  count,
  onClick,
  children,
}: {
  active: boolean;
  count: number;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors",
        active
          ? "bg-[var(--brand)] text-white"
          : "bg-[var(--surface-muted)] text-[var(--text-body)] hover:opacity-80",
      )}
    >
      {children}
      <span
        className={cn(
          "rounded-full px-1.5 text-[10px] tabular-nums",
          active ? "bg-white/20" : "bg-[var(--border)]",
        )}
      >
        {count}
      </span>
    </button>
  );
}

/**
 * Icon + colour of one carrier sub-status. QS strings carry dates
 * ("Hub operation-Scheduled delivery(2026-10-26)"), so they are never matched
 * whole — only on lower-cased KEYWORDS, in priority order (the first rule that
 * hits wins: "refused" must beat "failed", "no answer" must beat "callcenter",
 * "return warehouse" must beat "arrived"). Unknown text falls back to a truck.
 * Classes are literal strings so Tailwind sees them.
 */
interface Tone {
  node: string;
  Icon: LucideIcon;
  border: string;
}
const T = {
  green: "bg-emerald-500/15 text-emerald-500 ring-emerald-500/30",
  sky: "bg-sky-500/15 text-sky-500 ring-sky-500/30",
  red: "bg-red-500/15 text-red-500 ring-red-500/30",
  amber: "bg-amber-500/15 text-amber-500 ring-amber-500/30",
  orange: "bg-orange-500/15 text-orange-500 ring-orange-500/30",
  violet: "bg-violet-500/15 text-violet-500 ring-violet-500/30",
  indigo: "bg-indigo-500/15 text-indigo-500 ring-indigo-500/30",
  pink: "bg-pink-500/15 text-pink-500 ring-pink-500/30",
  slate: "bg-slate-500/15 text-slate-400 ring-slate-500/30",
} as const;
const B = {
  green: "border-emerald-500",
  sky: "border-sky-500",
  red: "border-red-500",
  amber: "border-amber-500",
  orange: "border-orange-500",
  violet: "border-violet-500",
  indigo: "border-indigo-500",
  pink: "border-pink-500",
  slate: "border-slate-500",
} as const;
const tone = (c: keyof typeof T, Icon: LucideIcon): Tone => ({ node: T[c], Icon, border: B[c] });

const LOGISTIC_RULES: [RegExp, Tone][] = [
  [/^delivered$/, tone("green", CheckCircle2)],
  [/refused/, tone("red", Ban)],
  [/no answer/, tone("red", PhoneMissed)],
  [/reschedul|scheduled delivery/, tone("amber", CalendarClock)],
  [/return|dto refund/, tone("pink", Undo2)],
  [/wrong|remote area|out of service|inaccessible|change location/, tone("orange", MapPinOff)],
  [/callcenter/, tone("violet", Headset)],
  [/out for delivery|on progress/, tone("sky", Truck)],
  [/failed|non-delivery|not available|money not ready|already bought|check the parcel/, tone("orange", AlertTriangle)],
  [/hub operation|distribution center|customs|inbound|departed|arrived/, tone("indigo", Warehouse)],
  [/pending creation|data regist|parcel sent|new order/, tone("slate", PackagePlus)],
];
const LOGISTIC_FALLBACK = tone("sky", Truck);

function logisticTone(status: string): Tone {
  const s = status.toLowerCase();
  return LOGISTIC_RULES.find(([re]) => re.test(s))?.[1] ?? LOGISTIC_FALLBACK;
}

/** The carrier's own sub-status log (QS) — never our statuses. Newest first. */
function LogisticList({ events }: { events: TrackingEvent[] }) {
  return (
    <ol className="max-h-[60vh] overflow-y-auto px-1.5 pb-1 pt-2">
      {events.map((e, i) => {
        const last = i === events.length - 1;
        const tn = logisticTone(e.status);
        return (
          <li key={`${i}-${e.at}`} className="grid grid-cols-[32px_1fr] gap-x-3">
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
                  tn.node,
                )}
              >
                <tn.Icon className="h-4 w-4" />
              </span>
            </span>
            <div className={cn("min-w-0", last ? "pb-1" : "pb-5")}>
              <p className="truncate text-xs font-semibold" title={e.status}>
                {e.status}
              </p>
              <p className="mt-0.5 text-xs tabular-nums text-[var(--text-body)]">
                <time dateTime={e.at.replace(" ", "T")}>{e.at}</time>
              </p>
              {e.reason && (
                <p className={cn(
                    "mt-1.5 whitespace-pre-wrap break-words rounded-[var(--radius-md)] border-s-2 bg-[var(--surface-muted)] px-2.5 py-1.5 text-xs text-[var(--text-body)]",
                    tn.border,
                  )}
                >
                  {e.reason}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function OrderCallsHistoryDialog({ open, order, onClose }: Props) {
  const { t } = useI18n();
  const contacts = order.contacts ?? [];
  const hasAwb = !!order.qsAwb;
  const [attempts, setAttempts] = React.useState<TrackingEvent[]>([]);
  const [loadingAttempts, setLoadingAttempts] = React.useState(hasAwb);
  const [picked, setPicked] = React.useState<Tab | null>(null);

  // Carrier sub-statuses: only orders that have an AWB, best effort (QS off /
  // no stored flow → an empty tab, never an error in the call history).
  React.useEffect(() => {
    if (!open || !hasAwb) return;
    let cancelled = false;
    setLoadingAttempts(true);
    fetchShipmentTracking({ orderId: order.id })
      .then((r) => !cancelled && setAttempts(r.events))
      .catch(() => !cancelled && setAttempts([]))
      .finally(() => !cancelled && setLoadingAttempts(false));
    return () => {
      cancelled = true;
    };
  }, [open, hasAwb, order.id]);

  // Default: Call Center, unless it is empty and the carrier has attempts.
  const tab: Tab =
    picked ?? (contacts.length === 0 && attempts.length > 0 ? "logistic" : "call");
  const waiting = picked === null && contacts.length === 0 && loadingAttempts;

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
      <div role="tablist" className="mb-3 flex flex-wrap gap-2">
        <Pill active={tab === "call"} count={contacts.length} onClick={() => setPicked("call")}>
          {t("callsHistory.tabCall")}
        </Pill>
        <Pill
          active={tab === "logistic"}
          count={attempts.length}
          onClick={() => setPicked("logistic")}
        >
          {t("callsHistory.tabLogistic")}
        </Pill>
      </div>
      {waiting ? (
        <p className="py-6 text-center text-sm text-[var(--text-muted)]">…</p>
      ) : tab === "logistic" ? (
        attempts.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--text-muted)]">
            {loadingAttempts ? "…" : t("callsHistory.noLogistic")}
          </p>
        ) : (
          <LogisticList events={attempts} />
        )
      ) : contacts.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--text-muted)]">
          {t("orders.noCallsYet")}
        </p>
      ) : (
        <ol className="max-h-[60vh] overflow-y-auto px-1.5 pb-1 pt-2">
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
