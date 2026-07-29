"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, FlagCell, Num, Pill, StatusPill, TrashIcon } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { fetchCountries, type AdminCountryRow } from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";
import { useDialog, useRowDialog } from "@/components/table/useRowDialog";
import { CountryFormDialog } from "./CountryFormDialog";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";

/**
 * All Countries — identity and reach.
 *
 * `showDate={false}`: `countries` has no `created_at`, so a date filter would
 * be a control that changes nothing. An inert filter is worse than a missing
 * one, because someone will eventually use it to explain a result.
 */
export default function CountriesPage() {
  const { t } = useI18n();
  const edit = useRowDialog<AdminCountryRow>();
  const create = useDialog();
  const remove = useRowDialog<AdminCountryRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);

  const columns: Array<Column<AdminCountryRow>> = React.useMemo(
    () => [
      {
        key: "name",
        primary: true,
        sortable: true,
        label: t("col.country"),
        render: (c) => (
          <span className="flex items-center gap-2">
            <FlagCell code={c.code} src={c.flagSvg} name={c.name} />
            <span className="font-medium">{c.name}</span>
          </span>
        ),
      },
      { key: "code", label: t("col.code"), sortable: true, render: (c) => <Num>{c.code}</Num> },
      {
        key: "currency",
        sortable: true,
        label: t("col.currency"),
        render: (c) => (
          <span className="text-xs">
            {c.currencyCode}
            {c.currencySymbol ? ` (${c.currencySymbol})` : ""}
          </span>
        ),
      },
      {
        key: "fee",
        label: t("col.fee"),
        align: "end",
        secondary: true,
        // An unconfigured country_fees row renders as a warning, not as a
        // blank: a missing fee shows "0" on the public product page, and this
        // is where that gets noticed before a seller does.
        render: (c) =>
          c.fulfillmentFee ? <Num>{c.fulfillmentFee}</Num> : <Pill tone="warning">—</Pill>,
      },
      {
        key: "products",
        sortable: true,
        label: t("col.products"),
        align: "end",
        render: (c) => <Num>{c.productsCount}</Num>,
      },
      {
        key: "lanesIn",
        sortable: true,
        label: t("col.lanesIn"),
        align: "end",
        render: (c) =>
          c.inboundLanes > 0 ? (
            <Num>{c.inboundLanes}</Num>
          ) : (
            <Pill tone="danger" title={t("cell.unreachable")}>0</Pill>
          ),
      },
      {
        key: "active",
        sortable: true,
        label: t("col.active"),
        render: (c) => <StatusPill status={c.active ? "active" : "inactive"} />,
      },
    ],
    [t],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "name, code, currency…" },
      { key: "active", label: t("col.active"), kind: "bool" },
    ],
    [t],
  );

  return (
    <>
      <DataTable<AdminCountryRow>
      title={t("page.countries")}
      exportKind="countries"
      columns={columns}
      filters={filters}
      rowKey={(c) => c.id}
      load={fetchCountries}
      showDate={false}
      refreshKey={refreshKey}
      headerActions={[
        {
          key: "create",
          label: "Add country",
          permission: "countries.manage",
          onSelect: create.show,
        },
      ]}
      rowActions={[
        {
          key: "edit",
          label: t("act.edit"),
          icon: <EditIcon />,
          tone: "primary",
          // Synchronous. The row is already in memory from the table, so the
          // dialog paints populated on the next frame — nothing to await.
          onSelect: edit.show,
          permission: "countries.manage",
        },
        {
          key: "delete",
          label: t("act.delete"),
          icon: <TrashIcon />,
          tone: "danger",
          // "Delete" archives. The dialog shows the cascade before confirming,
          // and the Archive section restores it — nothing here is destructive.
          onSelect: remove.show,
          permission: "countries.manage",
        },
      ]}
      />

      <CountryFormDialog
        open={create.open}
        row={null}
        onClose={create.close}
        onSaved={refresh}
      />
      <CountryFormDialog
        open={edit.open}
        row={edit.row}
        onClose={edit.close}
        onSaved={refresh}
      />
      <ArchiveDialog
        open={remove.open}
        onClose={remove.close}
        entity="country"
        id={remove.row ? String(remove.row.id) : null}
        name={remove.row?.name}
        onDone={refresh}
      />
    </>
  );
}

