"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { DateCell, Pill, EditIcon, TrashIcon, type Tone } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { fetchTraders, type AdminTraderRow } from "@/lib/api/admin";
import { fetchTraderListStats, fetchTraderStatuses, type TraderListStat, type TraderStatus } from "@/lib/api/trader-wallet";
import { formatMoney, formatUsd } from "@/lib/api/wallet";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { Icon } from "@/components/shell/icons";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useI18n } from "@/lib/i18n";
import { useDialog, useRowDialog } from "@/components/table/useRowDialog";
import { TraderFormDialog } from "./TraderFormDialog";
import { useBulkArchive } from "@/components/table/useBulkArchive";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";

/** A trader plus what his wallet says; stats are null without `traders.wallet.view`. */
type TraderListRow = AdminTraderRow & {
  stats: TraderListStat | null;
  status: TraderStatus["status"] | null;
};

const STATUS_TONE: Record<TraderStatus["status"], Tone> = {
  active: "success",
  idle: "warning",
  inactive: "neutral",
};

const DASH = <span className="text-[13px] text-[var(--text-faint)]">—</span>;

/**
 * Traders (suppliers with a short code used as a SKU prefix).
 *
 * Create/edit stays a dialog — same pattern as Countries. Archive confirmation
 * is its own dialog so the cascade is visible before committing.
 */
export default function TradersPage() {
  const { t } = useI18n();
  const router = useAppRouter();
  const create = useDialog();
  const edit = useRowDialog<TraderListRow>();
  const remove = useRowDialog<TraderListRow>();
  const user = useDashboardUser();
  const canSeeWallet = (user?.permissions ?? []).includes("traders.wallet.view");

  const load = React.useCallback(
    async (q: URLSearchParams) => {
      const page = await fetchTraders(q);
      // A failed wallet or status call must not break the list itself.
      const ids = page.rows.map((r) => Number(r.id));
      const [stats, statuses] = await Promise.all([
        canSeeWallet && ids.length ? fetchTraderListStats(ids).catch(() => []) : [],
        ids.length ? fetchTraderStatuses(ids).catch(() => []) : [],
      ]);
      const statusById = new Map(statuses.map((s) => [s.traderId, s.status]));
      const byId = new Map(stats.map((s) => [s.traderId, s]));
      return {
        ...page,
        rows: page.rows.map((r): TraderListRow => ({
          ...r,
          stats: byId.get(Number(r.id)) ?? null,
          status: statusById.get(Number(r.id)) ?? null,
        })),
      };
    },
    [canSeeWallet],
  );
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);
  const bulkArchive = useBulkArchive<TraderListRow>({
    entity: "trader",
    permission: "traders.manage",
    onDone: refresh,
  });

  const columns: Array<Column<TraderListRow>> = React.useMemo(() => {
    const widget = (tone: Tone, label: string, count: number, pieces?: number) => (
      <Pill tone={tone}>
        {count} {label}
        {pieces !== undefined && (
          <>
            <span aria-hidden="true" className="h-1 w-1 rounded-full bg-current" />
            {pieces} {t("trader.pcs")}
          </>
        )}
      </Pill>
    );
    const wallet: Array<Column<TraderListRow>> = [
      {
        key: "balance",
        label: t("trader.balance"),
        render: (r) =>
          r.stats ? (
            <span className="inline-flex flex-col items-start leading-tight">
              <span
                className="font-semibold tabular-nums"
                dir="ltr"
                style={{
                  color: r.stats.availableSrc.startsWith("-")
                    ? "var(--color-danger)"
                    : "var(--text-heading)",
                }}
              >
                {formatMoney(r.stats.availableSrc, r.stats.currencyCode)}
              </span>
              {r.stats.currencyCode !== "USD" && (
                <span className="text-[11px] tabular-nums text-[var(--text-faint)]">
                  {formatUsd(r.stats.availableBase)}
                </span>
              )}
            </span>
          ) : (
            DASH
          ),
      },
      {
        key: "orders",
        label: t("trader.ordersColumn"),
        render: (r) => {
          const s = r.stats;
          if (!s || s.delivered.orders + s.dispatching.orders + s.returned.orders === 0) return DASH;
          return (
            <span className="inline-grid grid-cols-[auto_auto] justify-items-start gap-1">
              {widget("info", t("trader.widget.orders"), s.delivered.orders)}
              {widget("warning", t("trader.widget.dispatching"), s.dispatching.orders, s.dispatching.pieces)}
              {widget("success", t("trader.widget.delivered"), s.delivered.orders, s.delivered.pieces)}
              {widget("danger", t("trader.widget.returned"), s.returned.orders, s.returned.pieces)}
            </span>
          );
        },
      },
    ];
    return [
      {
        key: "name",
        primary: true,
        sortable: true,
        label: t("col.name"),
        render: (r) => (
          <span className="inline-flex flex-col items-start leading-tight">
            <span className="font-medium">{r.name}</span>
            <span className="text-[11px] font-normal text-[var(--text-faint)]">
              {t("trader.code")}: {r.code}
            </span>
          </span>
        ),
      },
      ...(canSeeWallet ? wallet : []),
      {
        key: "active",
        label: t("col.active"),
        render: (r) => (
          <span className="inline-flex flex-col items-start gap-1">
            {r.status ? (
              <Pill tone={STATUS_TONE[r.status]}>
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
                {t(`trader.status.${r.status}`)}
              </Pill>
            ) : (
              DASH
            )}
            <span title={t("col.updated")}>
              <DateCell iso={r.updatedAt} />
            </span>
          </span>
        ),
      },
    ];
  }, [t, canSeeWallet]);

  const filters: FilterDef[] = React.useMemo(
    () => [
      {
        key: "search",
        label: t("table.filters"),
        kind: "search",
        placeholder: "name, code…",
      },
      { key: "active", label: t("col.active"), kind: "bool" },
    ],
    [t],
  );

  return (
    <>
      <DataTable<TraderListRow>
        title={t("page.traders")}
        exportKind="traders"
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        load={load}
        refreshKey={refreshKey}
        bulkActions={[bulkArchive.action]}
        headerActions={[
          {
            key: "create",
            label: "Add trader",
            permission: "traders.manage",
            onSelect: create.show,
          },
        ]}
        rowActions={[
          {
            key: "edit",
            label: t("act.edit"),
            icon: <EditIcon />,
            tone: "primary",
            onSelect: edit.show,
            permission: "traders.manage",
          },
          {
            key: "wallet",
            label: t("nav.wallet"),
            icon: <Icon name="wallet" size={14} />,
            tone: "success",
            onSelect: (r) => router.push(`/traders/${r.id}/wallet`),
            permission: "traders.wallet.view",
          },
          {
            key: "delete",
            label: t("act.delete"),
            icon: <TrashIcon />,
            tone: "danger",
            onSelect: remove.show,
            permission: "traders.manage",
          },
        ]}
      />

      <TraderFormDialog
        open={create.open}
        row={null}
        onClose={create.close}
        onSaved={refresh}
      />
      <TraderFormDialog
        open={edit.open}
        row={edit.row}
        onClose={edit.close}
        onSaved={refresh}
      />
      <ArchiveDialog
        open={remove.open}
        onClose={remove.close}
        entity="trader"
        id={remove.row ? String(remove.row.id) : null}
        name={remove.row?.name}
        onDone={refresh}
      />
      {bulkArchive.dialog}
    </>
  );
}
