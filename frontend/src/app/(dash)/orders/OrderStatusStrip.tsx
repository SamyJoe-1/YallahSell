"use client";
import { hasMerchantActions } from "@/lib/dashboard-kind";

import { currencyLabel } from "@/lib/currency";
import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { cn } from "@/lib/cn";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { rateBandClass, type RateBandKind } from "@/components/analytics/RateCell";
import type { DatePreset } from "@/components/table/types";
import {
  fetchOrderMoneySummary,
  fetchOrderStatusCounts,
  formatMoney,
  type OrderMoneyBlock,
  type OrderMoneySummary,
  type OrderStatus,
  type OrderTone,
} from "@/lib/api/orders";
import { isColdPath, isMerchantsPath } from "@/lib/orders-scope";
import { useDashboardUser } from "@/components/shell/DashboardShell";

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
  tone: CardTone;
}

/** Order tones plus a strip-only violet so WFD never reads like DIP (sky). */
export type CardTone = OrderTone | "violet";

/** The eight cards, in the order the owner specified. */
export const ORDER_CARD_GROUPS: OrderCardGroup[] = [
  { key: "all", labelKey: "orders.tab.all", statuses: [], tone: "neutral" },
  {
    key: "pending",
    labelKey: "status.pending",
    statuses: ["pending"],
    tone: "info",
  },
  { key: "no_answer", labelKey: "status.no_answer", statuses: ["no_answer"], tone: "warning" },
  { key: "confirmed", labelKey: "status.confirmed", statuses: ["confirmed"], tone: "success" },
  { key: "wfd", labelKey: "orders.card.wfd", statuses: ["wfd"], tone: "violet" },
  { key: "dip", labelKey: "orders.card.dip", statuses: ["dip"], tone: "info" },
  { key: "delivered", labelKey: "status.delivered", statuses: ["delivered"], tone: "success" },
  { key: "returned", labelKey: "status.returned", statuses: ["returned"], tone: "danger" },
];

/**
 * Merchants keep the original eight: Cancelled, and the combined WFD / DIP card.
 * Everyone else (admin / staff) gets WFD and DIP split in `ORDER_CARD_GROUPS`.
 */
const MERCHANT_ONLY_GROUPS: OrderCardGroup[] = [
  { key: "cancelled", labelKey: "status.cancelled", statuses: ["cancelled"], tone: "danger" },
  { key: "wfd_dip", labelKey: "orders.card.shipping", statuses: ["wfd", "dip"], tone: "info" },
];
export const MERCHANT_CARD_GROUPS: OrderCardGroup[] = ORDER_CARD_GROUPS.flatMap((g) =>
  g.key === "wfd" ? [MERCHANT_ONLY_GROUPS[0]] : g.key === "dip" ? [MERCHANT_ONLY_GROUPS[1]] : [g],
);
/** Every card either view can emit, so `?cards=` resolves whoever opens the link. */
const ALL_CARD_GROUPS: OrderCardGroup[] = [...ORDER_CARD_GROUPS, ...MERCHANT_ONLY_GROUPS];

/**
 * The three MONEY cards. Each is also a filter: its `?cards=` key maps to the
 * exact status set its figure is computed from, so clicking a card lists the
 * very orders that add up to the number on it.
 *
 *   revenue  → everything except cancelled / duplicated / returned
 *   earnings → delivered only
 *   returns  → returned only
 *
 * Keep `revenue` in step with `REVENUE_EXCLUDED` in
 * `backend/src/orders/order-money-summary.ts`.
 */
export const MONEY_CARD_GROUPS = {
  revenue: [
    "pending",
    "processing",
    "delayed",
    "no_answer",
    "confirmed",
    "wfd",
    "dip",
    "delivered",
  ],
  earnings: ["delivered"],
  returns: ["returned"],
} as const satisfies Record<string, readonly OrderStatus[]>;

type MoneyKey = keyof typeof MONEY_CARD_GROUPS;

/** Look up a group's statuses by its `?cards=` key. */
export function cardGroupStatuses(key: string | null): OrderStatus[] {
  if (!key) return [];
  if (key in MONEY_CARD_GROUPS) return [...MONEY_CARD_GROUPS[key as MoneyKey]];
  return ALL_CARD_GROUPS.find((g) => g.key === key)?.statuses ?? [];
}

/**
 * Per-tone skin — the SAME tinted-tile language as `<TotalsCard>` (a faint
 * colour wash + a colour-matched number + a watermark glyph), just shrunk to
 * strip size. Every tone carries an explicit light AND dark value so the wash
 * survives a theme flip instead of vanishing into the surface.
 */
export const TONE_SKIN: Record<CardTone, { box: string; text: string }> = {
  violet: {
    box: "bg-violet-50 dark:bg-violet-500/10",
    text: "text-violet-700 dark:text-violet-300",
  },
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
  className: "h-10 w-10",
  fill: "none",
  viewBox: "0 0 24 24",
  "aria-hidden": true,
} as const;

export const CARD_ICON: Record<string, React.ReactNode> = {
  all: (
    <svg {...ICON_ATTRS}>
      <path d="M4 5h16M4 12h16M4 19h16" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  ),
  pending: (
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
  confirmed: (
    <svg {...ICON_ATTRS}>
      <rect x="4" y="4" width="16" height="16" rx="3" stroke="currentColor" strokeWidth="1.7" />
      <path d="m8.5 12 2.5 2.5 4.5-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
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
  wfd: (
    <svg {...ICON_ATTRS}>
      <path d="M5 4h14M5 20h14M7 4c0 5 5 5 5 8s-5 3-5 8M17 4c0 5-5 5-5 8s5 3 5 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  dip: (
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

export function Card({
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

const MOBILE_COLUMNS: string[][] = [
  ["all", "pending", "no_answer", "confirmed"],
  ["wfd", "dip", "delivered", "returned"],
];
const MERCHANT_MOBILE_COLUMNS: string[][] = [
  ["all", "pending", "no_answer", "confirmed"],
  ["cancelled", "wfd_dip", "delivered", "returned"],
];

/** Dark navy gradient shell shared by every mobile card (the owner's reference). */
export const DARK_CARD =
  "rounded-[var(--radius-md)] bg-gradient-to-br from-primary-500/[0.16] to-primary-500/[0.05] p-3 max-[399px]:p-1.5 ring-1 ring-inset ring-primary-500/25 dark:from-primary-900 dark:via-primary-950 dark:to-[#0a1229] dark:shadow-sm dark:ring-white/10";

/** Value colours that stay legible on the navy surface. */
export const DARK_VALUE: Record<CardTone, string> = {
  violet: "text-violet-600 dark:text-violet-400",
  neutral: "text-slate-600 dark:text-slate-200",
  info: "text-sky-600 dark:text-sky-400",
  success: "text-emerald-600 dark:text-emerald-400",
  warning: "text-amber-600 dark:text-amber-400",
  danger: "text-rose-600 dark:text-rose-400",
};

/**
 * One line of a dark card: icon + label at the start, coloured value at the
 * end. The whole line is the filter button.
 */
export function DarkLine({
  label,
  value,
  approx,
  count,
  valueClass,
  icon,
  active,
  onClick,
}: {
  label: React.ReactNode;
  value: string;
  /** ≈ USD figure — its own colour, with a clear gap after the local one. */
  approx?: string | null;
  /** Order count — same line as the price, never wrapped below it. */
  count?: React.ReactNode;
  valueClass: string;
  icon: React.ReactNode;
  /** Omit both `active` and `onClick` for a read-only line (the wallet cards). */
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      aria-pressed={onClick ? Boolean(active) : undefined}
      className={cn(
        "flex w-full min-w-0 items-center justify-between gap-2 rounded-md px-1.5 py-1.5 max-[399px]:gap-1 max-[399px]:px-1 text-start transition disabled:cursor-default",
        active
          ? "bg-primary-500/15 ring-1 ring-inset ring-primary-500/50 dark:bg-white/15 dark:ring-white/40"
          : onClick && "hover:bg-primary-500/10 dark:hover:bg-white/5",
      )}
    >
      <span className="flex min-w-0 items-center gap-1.5 text-[var(--text-strong)] dark:text-white">
        <span className="h-[18px] w-[18px] shrink-0 opacity-80 [&_svg]:h-full [&_svg]:w-full">
          {icon}
        </span>
        <span className="min-w-0 truncate text-[12.5px] font-semibold">{label}</span>
      </span>
      <span className="flex shrink-0 items-baseline gap-x-3 whitespace-nowrap">
        <span className={cn("font-display text-[14px] font-[800] leading-tight tabular-nums", valueClass)}>
          {value}
        </span>
        {approx && (
          <span className="text-[12px] font-bold leading-tight text-[var(--text-strong)] tabular-nums max-[419px]:hidden dark:text-white">
            {approx}
          </span>
        )}
        {count && (
          <span className="rounded-full bg-primary-500/15 px-1.5 text-[10px] font-semibold leading-[18px] text-[var(--text-muted)] tabular-nums dark:bg-white/10 dark:text-white/70">
            {count}
          </span>
        )}
      </span>
    </button>
  );
}

interface MoneyDef {
  key: MoneyKey;
  labelKey: MessageKey;
  /** Gradient of the tone's colour — white text on a saturated wash. */
  gradient: string;
  tone: OrderTone;
  icon: React.ReactNode;
}

const MONEY_ICON_ATTRS = {
  className: "h-full w-full",
  fill: "none",
  viewBox: "0 0 24 24",
  "aria-hidden": true,
} as const;

const SHORT_LABEL: Record<MoneyKey, MessageKey> = {
  revenue: "orders.money.revenueShort",
  earnings: "orders.money.earningsShort",
  returns: "orders.money.returnsShort",
};

export const MONEY_CARDS: MoneyDef[] = [
  {
    key: "revenue",
    tone: "warning",
    labelKey: "orders.money.revenue",
    gradient: "bg-gradient-to-br from-amber-500/80 to-orange-600/80 dark:from-amber-500/25 dark:to-orange-500/10 dark:ring-1 dark:ring-inset dark:ring-amber-400/25",
    icon: (
      <svg {...MONEY_ICON_ATTRS}>
        <path d="M4 17 9.5 11.5l3.5 3.5L20 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M14.5 7H20v5.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    key: "earnings",
    tone: "success",
    labelKey: "orders.money.earnings",
    gradient: "bg-gradient-to-br from-emerald-600/80 to-teal-700/80 dark:from-emerald-500/25 dark:to-teal-500/10 dark:ring-1 dark:ring-inset dark:ring-emerald-400/25",
    icon: (
      <svg {...MONEY_ICON_ATTRS}>
        <rect x="3" y="6.5" width="18" height="11" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
        <circle cx="12" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.7" />
      </svg>
    ),
  },
  {
    key: "returns",
    tone: "danger",
    labelKey: "orders.money.returns",
    gradient: "bg-gradient-to-br from-rose-500/80 to-red-600/80 dark:from-rose-500/25 dark:to-red-500/10 dark:ring-1 dark:ring-inset dark:ring-rose-400/25",
    icon: (
      <svg {...MONEY_ICON_ATTRS}>
        <path d="M9 5 4 10l5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M4 10h10a6 6 0 0 1 0 12h-3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
];

/**
 * Local figure plus ≈USD when the block is ONE currency; USD alone when the
 * filtered set mixes currencies (a local sum of SAR + AED means nothing).
 */
function moneyLines(b: OrderMoneyBlock): { main: string; approx: string | null } {
  const usd = `$${formatMoney(b.usdAmount)}`;
  if (!b.currencyCode || b.currencyCode === "USD") return { main: usd, approx: null };
  return {
    main: `${formatMoney(b.localAmount)} ${currencyLabel(b.currencyCode, b.currencySymbol)}`,
    approx: `≈ ${usd}`,
  };
}

/**
 * `n/shipped · pct%`, the percentage coloured by the SAME owner bands as
 * `/insights` and `/reports` (`rateBandClass`: delivery 45/55, rto 55/45 inverted).
 * No shipped orders → neutral, never a red 0%.
 *
 * `solid` puts the badge on an opaque chip — needed on the saturated desktop
 * gradients, where a green or red number would vanish into a green or red card.
 */
function RateBadge({
  n,
  shipped,
  kind,
  solid = false,
}: {
  n: number;
  shipped: number;
  kind: RateBandKind;
  solid?: boolean;
}) {
  const has = shipped > 0;
  const cls = has ? rateBandClass(kind, n / shipped) : "text-[var(--text-muted)]";
  return (
    <span
      className={cn(
        "tabular-nums",
        solid && "rounded-full bg-white px-2 py-px font-bold dark:bg-[var(--surface)]",
      )}
    >
      <span className={solid ? "text-[var(--text-strong)]" : undefined}>
        {n}
      </span>
      {has && <span className={cn("font-bold", cls)}> · {Math.round((n / shipped) * 100)}%</span>}
    </span>
  );
}

function MoneyCard({
  def,
  label,
  block,
  money,
  active,
  onClick,
  compact = false,
  t,
}: {
  def: MoneyDef;
  label: string;
  block: OrderMoneyBlock | null;
  money: OrderMoneySummary | null;
  active: boolean;
  onClick: () => void;
  compact?: boolean;
  t: (k: MessageKey) => string;
}) {
  const lines = block ? moneyLines(block) : null;
  const sub: React.ReactNode =
    def.key === "earnings" && money ? (
      <>
        {t("orders.money.deliveryRate")}{" "}
        <RateBadge solid kind="delivery" n={money.delivered} shipped={money.shipped} />
      </>
    ) : def.key === "returns" && money ? (
      <>
        {t("orders.money.returnRate")}{" "}
        <RateBadge solid kind="rto" n={money.returns.count} shipped={money.shipped} />
      </>
    ) : block ? (
      `${block.count} ${t("orders.money.orders")}`
    ) : (
      "…"
    );

  return (
    <MoneyTile
      gradient={def.gradient}
      icon={def.icon}
      label={label}
      main={lines ? lines.main : "…"}
      approx={lines?.approx}
      sub={sub}
      active={active}
      onClick={onClick}
      compact={compact}
    />
  );
}

/** The money card's face, also used above the purchase orders. */
export function MoneyTile({
  gradient,
  icon,
  label,
  main,
  approx,
  sub,
  active,
  onClick,
  compact = false,
}: {
  gradient: string;
  icon: React.ReactNode;
  label: string;
  main: string;
  approx?: string | null;
  sub: React.ReactNode;
  active: boolean;
  onClick: () => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "relative flex min-w-0 items-center gap-3 overflow-hidden rounded-[var(--radius-md)] text-start text-white shadow-sm transition",
        gradient,
        compact ? "px-3 py-2.5" : "px-4 py-3",
        active
          ? "ring-2 ring-offset-2 ring-offset-[var(--surface)] ring-primary-500"
          : "hover:brightness-105",
      )}
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/20 p-2">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[10.5px] font-bold uppercase leading-tight tracking-wide text-white/85">
          {label}
        </span>
        <span className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-1.5">
          <span className="font-display text-[18px] font-[800] leading-tight tabular-nums">
            {main}
          </span>
          {approx && (
            <span className="text-[11px] font-semibold text-white/80 tabular-nums">
              {approx}
            </span>
          )}
        </span>
        <span className="mt-0.5 block truncate text-[11px] font-medium text-white/85 tabular-nums">
          {sub}
        </span>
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
  const isMerchant = hasMerchantActions(useDashboardUser()?.roleKey);
  const cardGroups = isMerchant ? MERCHANT_CARD_GROUPS : ORDER_CARD_GROUPS;
  const mobileColumns = isMerchant ? MERCHANT_MOBILE_COLUMNS : MOBILE_COLUMNS;
  const router = useAppRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const active = params.get("cards");
  // The whole table query string — the cards re-fetch whenever ANY of it moves
  // (date window, type, country, search…), so the numbers never drift from the
  // rows below them. When the URL carries no explicit window, fold in the
  // table's baseline preset so the strip counts the SAME rows the table lists.
  // Mounted under /orders/cold the cards count the in-house accounts' orders.
  const cold = isColdPath(pathname);
  const merchants = isMerchantsPath(pathname);
  const qs = React.useMemo(() => {
    const p = new URLSearchParams(params.toString());
    if (!p.get("date") && defaultDatePreset) p.set("date", defaultDatePreset);
    if (cold) p.set("cold", "1");
    if (merchants) p.set("skipHidden", "1");
    return p.toString();
  }, [params, defaultDatePreset, cold, merchants]);

  // A clicked status TAB narrows the three money cards to its statuses; a clicked
  // MONEY card does not (the three must stay comparable and clickable).
  const moneyStatuses: OrderStatus[] | undefined =
    active && !(active in MONEY_CARD_GROUPS) ? cardGroupStatuses(active) : undefined;
  const moneyKey = (moneyStatuses ?? []).join(",");

  const [counts, setCounts] = React.useState<Record<string, number> | null>(null);
  const [money, setMoney] = React.useState<OrderMoneySummary | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    const sp = new URLSearchParams(qs);
    fetchOrderStatusCounts(sp, { agentId })
      .then((list) => {
        if (cancelled) return;
        setCounts(Object.fromEntries(list.map((c) => [c.status, c.count])));
      })
      .catch(() => !cancelled && setCounts({}));
    // Independent of the counts: a failure here must not blank the status cards.
    fetchOrderMoneySummary(sp, { agentId, statuses: moneyStatuses })
      .then((m) => !cancelled && setMoney(m))
      .catch(() => !cancelled && setMoney(null));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qs, agentId, refreshKey, moneyKey]);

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

  const byKey = (k: string): OrderCardGroup =>
    ALL_CARD_GROUPS.find((g) => g.key === k)!;
  const isActive = (k: string): boolean => (k === "all" ? !active : active === k);

  // ≥640: the eight-card grid (4-up, then 8-up from `xl` — `lg` put ~110px
  // cards on a laptop with no room for two-word labels), then the three money
  // cards on their own row. <640: two tall cards (four statuses each) plus one
  // full-width card carrying all three money lines.
  return (
    <div className="space-y-2">
      <div className="hidden gap-2 sm:grid sm:grid-cols-4 xl:grid-cols-8">
        {cardGroups.map((g) => (
          <Card
            key={g.key}
            label={t(g.labelKey)}
            count={sum(g.statuses)}
            skin={TONE_SKIN[g.tone]}
            icon={CARD_ICON[g.key]}
            active={isActive(g.key)}
            onClick={() => go(g.key)}
          />
        ))}
      </div>

      <div className="hidden grid-cols-3 gap-2 sm:grid">
        {MONEY_CARDS.map((m) => (
          <MoneyCard
            key={m.key}
            def={m}
            label={t(m.labelKey)}
            block={money?.[m.key] ?? null}
            money={money}
            active={active === m.key}
            onClick={() => go(m.key)}
            t={t}
          />
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:hidden">
        {mobileColumns.map((col, i) => (
          <div key={i} className={cn(DARK_CARD, "flex flex-col gap-0.5")}>
            {col.map((k) => {
              const g = byKey(k);
              const c = sum(g.statuses);
              return (
                <DarkLine
                  key={k}
                  label={t(g.labelKey)}
                  value={c === null ? "…" : String(c)}
                  valueClass={DARK_VALUE[g.tone]}
                  icon={CARD_ICON[k]}
                  active={isActive(k)}
                  onClick={() => go(k)}
                />
              );
            })}
          </div>
        ))}
      </div>

      <div className={cn(DARK_CARD, "flex flex-col gap-0.5 sm:hidden")}>
        {MONEY_CARDS.map((m) => {
          const b = money?.[m.key] ?? null;
          const l = b ? moneyLines(b) : null;
          const cnt: React.ReactNode =
            m.key === "earnings" && money ? (
              <RateBadge kind="delivery" n={money.delivered} shipped={money.shipped} />
            ) : m.key === "returns" && money ? (
              <RateBadge kind="rto" n={b?.count ?? 0} shipped={money.shipped} />
            ) : b ? (
              String(b.count)
            ) : null;
          return (
            <DarkLine
              key={m.key}
              label={
                <>
                  {/* Below 360px the "Total" prefix goes too. */}
                  <span className="max-[359px]:hidden">{t("orders.money.total")} </span>
                  {t(SHORT_LABEL[m.key])}
                </>
              }
              value={l ? l.main : "…"}
              approx={l?.approx ?? null}
              count={cnt}
              valueClass={DARK_VALUE[m.tone]}
              icon={m.icon}
              active={active === m.key}
              onClick={() => go(m.key)}
            />
          );
        })}
      </div>
    </div>
  );
}
