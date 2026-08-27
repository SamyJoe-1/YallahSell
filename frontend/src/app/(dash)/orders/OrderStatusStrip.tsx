"use client";

import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useI18n, type MessageKey } from "@/lib/i18n";
import {
  fetchOrderStatusCounts,
  type OrderStatus,
  type OrderType,
} from "@/lib/api/orders";

/**
 * The per-status count strip that sits above the Orders table on the All /
 * My Orders views.
 *
 * It is NOT part of `<DataTable>` — every section shares that component
 * untouched. This is a sibling that reads the same URL: each chip is a link
 * that sets `?status=<s>` (the table's own `status` FilterDef), so clicking a
 * chip filters the table and the table's filter chip reflects it. Counts come
 * from `orderStatusCounts`, cached apart from the list at 5 minutes.
 */

const STATUS_KEYS: Array<{ status: OrderStatus; labelKey: MessageKey }> = [
  { status: "pending", labelKey: "status.pending" },
  { status: "processing", labelKey: "status.processing" },
  { status: "no_answer", labelKey: "status.no_answer" },
  { status: "confirmed", labelKey: "status.confirmed" },
  { status: "wfd", labelKey: "status.wfd" },
  { status: "dip", labelKey: "status.dip" },
  { status: "delivered", labelKey: "status.delivered" },
  { status: "returned", labelKey: "status.returned" },
  { status: "cancelled", labelKey: "status.cancelled" },
  { status: "duplicated", labelKey: "status.duplicated" },
];

interface Props {
  /** Pins the counts to one operator — set for the "My Orders" view. */
  agentId?: string | null;
  /** Refetch trigger — bump after an assign so counts don't lag the table. */
  refreshKey?: number;
}

function Chip({
  label,
  n,
  on,
  onClick,
}: {
  label: string;
  n: number | null;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={
        "flex shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] border px-2.5 py-1 text-xs font-medium transition-colors " +
        (on
          ? "border-primary-500 bg-primary-600 text-white"
          : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:bg-[var(--surface-muted)]")
      }
    >
      <span>{label}</span>
      <span
        className={
          "rounded px-1 tabular-nums " +
          (on ? "bg-white/20" : "bg-[var(--surface-muted)]")
        }
      >
        {n ?? "…"}
      </span>
    </button>
  );
}

export function OrderStatusStrip({ agentId = null, refreshKey = 0 }: Props) {
  const { t } = useI18n();
  const router = useAppRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const active = params.get("status");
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

  const total = counts
    ? Object.values(counts).reduce((a, b) => a + b, 0)
    : null;

  const go = (status: string | null): void => {
    const next = new URLSearchParams(params.toString());
    if (status) next.set("status", status);
    else next.delete("status");
    next.delete("page");
    router.replace(`${pathname}?${next.toString()}`);
  };

  return (
    <div className="flex gap-1.5 overflow-x-auto pb-1">
      <Chip
        label={t("orders.tab.all")}
        n={total}
        on={!active}
        onClick={() => go(null)}
      />
      {STATUS_KEYS.map((s) => (
        <Chip
          key={s.status}
          label={t(s.labelKey)}
          n={counts ? (counts[s.status] ?? 0) : null}
          on={active === s.status}
          onClick={() => go(active === s.status ? null : s.status)}
        />
      ))}
    </div>
  );
}
