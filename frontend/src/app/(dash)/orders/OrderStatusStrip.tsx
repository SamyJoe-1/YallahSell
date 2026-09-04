"use client";

import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { cn } from "@/lib/cn";
import { useI18n, type MessageKey } from "@/lib/i18n";
import type { DatePreset } from "@/components/table/types";
import {
  fetchOrderStatusCounts,
  type OrderStatus,
  type OrderTone,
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
 * expensive half) and are summed per group, scoped to the EXACT same filters
 * the table is showing — date window, type, country, city, merchant, search,
 * agent — minus the status axis itself (each card owns its group's count no
 * matter which is active).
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

/**
 * Per-tone skin — the SAME tinted-tile language as `<TotalsCard>` (a faint
 * colour wash + a colour-matched number + a watermark glyph), just shrunk to
 * strip size. Every tone carries an explicit light AND dark value so the wash
 * survives a theme flip instead of vanishing into the surface.
 */
const TONE_SKIN: Record<OrderTone, { box: string; text: string }> = {
  neutral: {
    box: "bg-[var(--surface-muted)]",
    text: "text-[var(--text-strong)]",
  },
  info: {
    box: "bg-sky-50 dark:bg-sky-500/10",
    text: "text-sky-600 dark:text-sky-300",
  },
  success: {
    box: "bg-emerald-50 dark:bg-emerald-500/10",
    text: "text-emerald-700 dark:text-emerald-300",
  },
  warning: {
    box: "bg-amber-50 dark:bg-amber-500/10",
    text: "text-amber-700 dark:text-amber-300",
  },
  danger: {
    box: "bg-rose-50 dark:bg-rose-500/10",
    text: "text-rose-700 dark:text-rose-300",
  },
};

/** Watermark glyph per card, keyed by group. Decoration only — `opacity-20`. */
const ICON_ATTRS = {
  className: "h-6 w-6",
  fill: "none",
  viewBox: "0 0 24 24",
  "aria-hidden": true,
} as const;

const CARD_ICON: Record<string, React.ReactNode> = {
  all: (
    <svg {...ICON_ATTRS}>
      <path d="M4 5h16M4 12h16M4 19h16" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  ),
  pending_proc: (
    <svg {...ICON_ATTRS}>
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M12 7.5V12l3 2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  no_answer: (
    <svg {...ICON_ATTRS}>
      <path d="M4 5c0 8 7 15 15 15l1.5-3.5-4-2-2 2c-2.2-1.2-4.3-3.3-5.5-5.5l2-2-2-4L4 5z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="m16 4 5 5m0-5-5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  ),
  duplicated: (
    <svg {...ICON_ATTRS}>
      <rect x="9" y="9" width="11" height="11" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M5 15H4V4h11v1" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  cancelled: (
    <svg {...ICON_ATTRS}>
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="m9 9 6 6m0-6-6 6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  ),
  wfd_dip: (
    <svg {...ICON_ATTRS}>
      <path d="M3 7h11v10H3zM14 10h4l3 3v4h-7" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx="7" cy="18" r="1.8" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="17" cy="18" r="1.8" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  ),
  delivered: (
    <svg {...ICON_ATTRS}>
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="m8.5 12 2.5 2.5 4.5-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  returned: (
    <svg {...ICON_ATTRS}>
      <path d="M9 5 4 10l5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 10h10a6 6 0 0 1 0 12h-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
};

interface Props {
  /** Pins the counts to one operator — set for the "My Orders" view. */
  agentId?: string | null;
  /**
   * The table's date baseline. An untouched URL has no `date` param, so without
   * this the strip would count all-time while the table shows the current month
   * — the exact mismatch this prop exists to close. Must be the SAME value the
   * page hands `<DataTable defaultDatePreset>`.
   */
  defaultDatePreset?: DatePreset;
  /** Bump after an assign so the cards don't lag the table. */
  refreshKey?: number;
}

function Card({
  label,
  count,
  skin,
  icon,
  active,
  onClick,
}: {
  label: string;
  count: number | null;
  skin: { box: string; text: string };
  icon: React.ReactNode;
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
      // the backstop. The tinted `skin.box` wash is the same idea as the totals
      // tiles; `ring` (not `border`) carries the active state so the box never
      // changes size between states.
      className={cn(
        "relative flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-md)] px-2.5 py-2 text-start transition",
        skin.box,
        active
          ? "opacity-100 ring-2 ring-inset ring-primary-500"
          : "opacity-90 ring-1 ring-inset ring-black/[0.04] hover:opacity-100 dark:ring-white/[0.04]",
      )}
    >
      {/* Watermark, not a badge: big, low-contrast, corner-pinned. */}
      <span className={cn("pointer-events-none absolute end-1 top-1 opacity-20", skin.text)}>
        {icon}
      </span>
      <span
        className={cn(
          // `min-h-[2.5em]` reserves EXACTLY two lines (leading-tight = 1.25 ×
          // 2), so a card whose label wraps ("Pending / Processing") is the
          // same height as one whose label doesn't — otherwise that one card
          // stands 6px proud of its row.
          "line-clamp-2 min-h-[2.5em] w-full pe-5 text-[10.5px] font-bold uppercase leading-tight tracking-wide",
          skin.text,
        )}
      >
        {label}
      </span>
      <span
        className={cn(
          "mt-1 block w-full truncate font-display text-[19px] font-[800] leading-none tabular-nums",
          skin.text,
        )}
      >
        {count ?? "…"}
      </span>
    </button>
  );
}

export function OrderStatusStrip({
  agentId = null,
  defaultDatePreset,
  refreshKey = 0,
}: Props) {
  const { t } = useI18n();
  const router = useAppRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const active = params.get("cards");
  // The whole table query string — the cards re-fetch whenever ANY of it moves
  // (date window, type, country, search…), so the numbers never drift from the
  // rows below them. When the URL carries no explicit window, fold in the
  // table's baseline preset so the strip counts the SAME rows the table lists.
  const qs = React.useMemo(() => {
    const p = new URLSearchParams(params.toString());
    if (!p.get("date") && defaultDatePreset) p.set("date", defaultDatePreset);
    return p.toString();
  }, [params, defaultDatePreset]);

  const [counts, setCounts] = React.useState<Record<string, number> | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    fetchOrderStatusCounts(new URLSearchParams(qs), { agentId })
      .then((list) => {
        if (cancelled) return;
        setCounts(Object.fromEntries(list.map((c) => [c.status, c.count])));
      })
      .catch(() => !cancelled && setCounts({}));
    return () => {
      cancelled = true;
    };
  }, [qs, agentId, refreshKey]);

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

  // 2-up on phones, 4-up on tablets, one row of 8 only once there is real width
  // for it. `lg` (1024) put eight ~110px cards on a laptop and the two-word
  // labels had nowhere to go — `xl` (1280) is the first width where a single
  // row reads cleanly.
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
      {ORDER_CARD_GROUPS.map((g) => (
        <Card
          key={g.key}
          label={t(g.labelKey)}
          count={sum(g.statuses)}
          skin={TONE_SKIN[g.tone]}
          icon={CARD_ICON[g.key]}
          active={g.key === "all" ? !active : active === g.key}
          onClick={() => go(g.key)}
        />
      ))}
    </div>
  );
}
