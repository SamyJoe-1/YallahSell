"use client";

import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useI18n, type MessageKey } from "@/lib/i18n";
import {
  fetchOrderStatusCounts,
  type OrderStatus,
  type OrderTone,
  type OrderType,
} from "@/lib/api/orders";

/**
 * The status STATE CARDS above the Orders table on All / My Orders.
 *
 * NOT part of `<DataTable>` — that component is shared untouched. This is a
 * sibling strip of eight compact cards. Each shows a live order count for a
 * status GROUP and doubles as a one-click filter: clicking sets `?cards=<key>`,
 * which the page's loader folds into the query as a `statuses` filter; clicking
 * the active card (or "All") clears it.
 *
 * Counts come from `orderStatusCounts` (cached apart from the list at 5m — the
 * expensive half) and are summed per group, scoped to the same type / search /
 * agent the table is showing.
 */

export interface OrderCardGroup {
  key: string;
  labelKey: MessageKey;
  /** Empty = no status filter ("All"). */
  statuses: OrderStatus[];
  tone: OrderTone;
}

/** The eight cards, in the order the owner specified. */
export const ORDER_CARD_GROUPS: OrderCardGroup[] = [
  { key: "all", labelKey: "orders.tab.all", statuses: [], tone: "neutral" },
  {
    key: "pending_proc",
    labelKey: "orders.card.pendingProc",
    statuses: ["pending", "processing"],
    tone: "info",
  },
  { key: "no_answer", labelKey: "status.no_answer", statuses: ["no_answer"], tone: "warning" },
  { key: "duplicated", labelKey: "status.duplicated", statuses: ["duplicated"], tone: "neutral" },
  { key: "cancelled", labelKey: "status.cancelled", statuses: ["cancelled"], tone: "danger" },
  { key: "wfd_dip", labelKey: "orders.card.shipping", statuses: ["wfd", "dip"], tone: "info" },
  { key: "delivered", labelKey: "status.delivered", statuses: ["delivered"], tone: "success" },
  { key: "returned", labelKey: "status.returned", statuses: ["returned"], tone: "danger" },
];

/** Look up a group's statuses by its `?cards=` key. */
export function cardGroupStatuses(key: string | null): OrderStatus[] {
  if (!key) return [];
  return ORDER_CARD_GROUPS.find((g) => g.key === key)?.statuses ?? [];
}

const TONE_COLOR: Record<OrderTone, string> = {
  neutral: "var(--text-heading)",
  success: "var(--color-success)",
  danger: "var(--color-danger)",
  warning: "var(--color-warning)",
  info: "var(--color-info)",
};

interface Props {
  /** Pins the counts to one operator — set for the "My Orders" view. */
  agentId?: string | null;
  /** Bump after an assign so the cards don't lag the table. */
  refreshKey?: number;
}

function Card({
  label,
  count,
  color,
  active,
  onClick,
}: {
  label: string;
  count: number | null;
  color: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      // `min-w-0` is load-bearing: a grid item defaults to `min-width:auto` and
      // will NOT shrink below its content, which is exactly how a long label
      // ("Pending / Processing") pushes out of its card. `overflow-hidden` is
      // the backstop.
      className={
        "flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-md)] border px-2.5 py-2 text-start transition-colors " +
        (active
          ? "border-primary-500 bg-primary-500/10 ring-1 ring-primary-500"
          : "border-[var(--border-subtle)] bg-[var(--surface-sunken)]/60 hover:border-[var(--border)] hover:bg-[var(--surface-muted)]")
      }
    >
      <span className="line-clamp-2 min-h-[1.9em] w-full text-[10.5px] font-bold uppercase leading-tight tracking-wide text-[var(--text-faint)]">
        {label}
      </span>
      <span
        className="mt-1 block w-full truncate font-display text-[19px] font-[800] leading-none tabular-nums"
        style={{ color }}
      >
        {count ?? "…"}
      </span>
    </button>
  );
}

export function OrderStatusStrip({ agentId = null, refreshKey = 0 }: Props) {
  const { t } = useI18n();
  const router = useAppRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const active = params.get("cards");
  const search = params.get("search");
  const type = params.get("type") as OrderType | null;

  const [counts, setCounts] = React.useState<Record<string, number> | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    fetchOrderStatusCounts({ agentId, type, search })
      .then((list) => {
        if (cancelled) return;
        setCounts(Object.fromEntries(list.map((c) => [c.status, c.count])));
      })
      .catch(() => !cancelled && setCounts({}));
    return () => {
      cancelled = true;
    };
  }, [agentId, type, search, refreshKey]);

  const sum = (statuses: OrderStatus[]): number | null => {
    if (!counts) return null;
    if (statuses.length === 0)
      return Object.values(counts).reduce((a, b) => a + b, 0);
    return statuses.reduce((a, s) => a + (counts[s] ?? 0), 0);
  };

  const go = (key: string): void => {
    const next = new URLSearchParams(params.toString());
    if (key === "all" || key === active) next.delete("cards");
    else next.set("cards", key);
    next.delete("page");
    router.replace(`${pathname}?${next.toString()}`);
  };

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
      {ORDER_CARD_GROUPS.map((g) => (
        <Card
          key={g.key}
          label={t(g.labelKey)}
          count={sum(g.statuses)}
          color={TONE_COLOR[g.tone]}
          active={g.key === "all" ? !active : active === g.key}
          onClick={() => go(g.key)}
        />
      ))}
    </div>
  );
}
