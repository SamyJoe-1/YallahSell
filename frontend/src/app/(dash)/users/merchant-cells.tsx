import { DateCell, EditIcon, Pill, StatusPill } from "@/components/table/cells";
import type { AdminUserRow, MerchantStats } from "@/lib/api/admin";
import type { useI18n } from "@/lib/i18n";

/** Cells for the Merchants page. A row without `stats` shows a dash. */
export type MerchantRow = AdminUserRow & {
  stats?: MerchantStats;
  /** Operation page: merchants this user is account manager of. */
  managed?: number;
  /** The figures are all-time rather than 48h / 30d. */
  allTime?: boolean;
};

type T = ReturnType<typeof useI18n>["t"];

const dash = <span className="text-xs text-[var(--text-muted)]">—</span>;

type CountWidgetProps = { tone: "info" | "warning"; icon?: React.ReactNode };

/** A count in a coloured chip; fixed width so the rates beside them line up. */
export function CountWidget({ tone, icon, count }: CountWidgetProps & { count: number }) {
  return (
    <span className="inline-flex min-w-[3.75rem] *:w-full *:justify-center">
      <Pill tone={tone}>
        {icon}
        <span className="text-sm tabular-nums">{count}</span>
      </Pill>
    </span>
  );
}

/**
 * Orders in the last 48h (or `days`), and how that pace compares with the
 * 30-day daily average: (48h ÷ 2) against (30d ÷ 30), as a signed percentage.
 */
export function OrdersPaceCell({
  stats,
  t,
  hint = "cell.ordersPace",
  widget,
  days = 2,
  recent = stats?.orders48h ?? 0,
}: {
  stats?: Pick<MerchantStats, "orders48h" | "orders30d">;
  /** Another recent window: its length in days and its count. */
  days?: number;
  recent?: number;
  t: T;
  /** Tooltip, with `{n}`, `{h}` and `{avg}`. */
  hint?: "cell.ordersPace" | "cell.callsPace" | "cell.ordersPaceToday" | "cell.callsPaceToday";
  /** Put the count in a coloured widget, with an optional icon. */
  widget?: CountWidgetProps;
}) {
  if (!stats) return dash;
  const daily = stats.orders30d / 30;
  const change = daily > 0 ? Math.round((recent / days / daily - 1) * 100) : null;
  return (
    <span
      className="flex items-center gap-1.5 whitespace-nowrap"
      title={t(hint, { n: recent, h: days * 24, avg: Math.round(daily * 10) / 10 })}
    >
      {widget ? (
        <CountWidget {...widget} count={recent} />
      ) : (
        <span className="text-sm font-semibold tabular-nums">{recent}</span>
      )}
      {change !== null && (
        <Pill tone={change > 0 ? "success" : change < 0 ? "danger" : "neutral"}>
          <span dir="ltr">{change > 0 ? `+${change}%` : `${change}%`}</span>
        </Pill>
      )}
    </span>
  );
}

const pct = (n: number, of: number): string => (of > 0 ? `${Math.round((n / of) * 100)}%` : "—");

export function RatesCell({ stats, t }: { stats?: MerchantStats; t: T }) {
  if (!stats || stats.orders === 0) return dash;
  const rate = (label: string, value: string, color: string) => (
    <span>
      <span className="text-[var(--text-muted)]">{label}: </span>
      <span className={`font-semibold tabular-nums ${color}`}>{value}</span>
    </span>
  );
  return (
    <span className="flex flex-col whitespace-nowrap text-[10.5px] leading-snug">
      <span className="flex gap-2">
        {rate(t("cell.rate.confirm"), pct(stats.confirmed, stats.confirmDenom), "text-info")}
        {rate(t("cell.rate.cancelled"), pct(stats.cancelled, stats.orders), "text-danger")}
      </span>
      <span className="flex gap-2">
        {rate(t("cell.rate.delivery"), pct(stats.delivered, stats.shipDenom), "text-success")}
        {rate(t("cell.rate.returned"), pct(stats.returned, stats.shipDenom), "text-warning")}
      </span>
    </span>
  );
}

/** Disabled wins; an active account with nothing in 48h is "Idle". */
export function MerchantStatusCell({
  row,
  t,
}: {
  row: Pick<MerchantRow, "active" | "status" | "stats">;
  t: T;
}) {
  if (!row.active) return <Pill tone="danger">{t("users.access.disabled")}</Pill>;
  if (row.status === "active" && row.stats?.orders48h === 0) {
    return (
      <Pill tone="warning" title={t("cell.idleHint")}>
        {t("cell.idle")}
      </Pill>
    );
  }
  return <StatusPill status={row.status} />;
}

export function RegisteredCell({
  row,
  t,
}: {
  row: Pick<MerchantRow, "createdAt" | "updatedAt">;
  t: T;
}) {
  return (
    <span className="flex flex-col leading-tight">
      <DateCell iso={row.createdAt} />
      <span
        className="mt-0.5 flex items-center gap-1 text-[var(--text-muted)] opacity-80"
        title={t("cell.lastUpdated")}
      >
        <DateCell iso={row.updatedAt} />
        <EditIcon />
      </span>
    </span>
  );
}
