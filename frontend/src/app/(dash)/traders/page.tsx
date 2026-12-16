"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { DateCell, Num, StatusPill, EditIcon, TrashIcon } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { fetchTraders, type AdminTraderRow } from "@/lib/api/admin";
import { Icon } from "@/components/shell/icons";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useI18n } from "@/lib/i18n";
import { useDialog, useRowDialog } from "@/components/table/useRowDialog";
import { TraderFormDialog } from "./TraderFormDialog";
import { useBulkArchive } from "@/components/table/useBulkArchive";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";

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
  const edit = useRowDialog<AdminTraderRow>();
  const remove = useRowDialog<AdminTraderRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);
  const bulkArchive = useBulkArchive<AdminTraderRow>({
    entity: "trader",
    permission: "traders.manage",
    onDone: refresh,
  });

  const columns: Array<Column<AdminTraderRow>> = React.useMemo(
    () => [
      {
        key: "name",
        primary: true,
        sortable: true,
        label: t("col.name"),
        render: (r) => <span className="font-medium">{r.name}</span>,
      },
      {
        key: "code",
        sortable: true,
        label: t("trader.code"),
        render: (r) => <Num>{r.code}</Num>,
      },
      {
        key: "active",
        sortable: true,
        label: t("col.active"),
        render: (r) => <StatusPill status={r.active ? "active" : "inactive"} />,
      },
      {
        key: "updatedAt",
        sortable: true,
        label: t("col.updated"),
        secondary: true,
        render: (r) => <DateCell iso={r.updatedAt} />,
      },
    ],
    [t],
  );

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
      <DataTable<AdminTraderRow>
        title={t("page.traders")}
        exportKind="traders"
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        load={fetchTraders}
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
