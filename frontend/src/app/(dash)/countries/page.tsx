"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, EyeIcon, FlagCell, Num, Pill, StatusPill, TrashIcon } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { fetchCountries, type AdminCountryRow } from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useDialog, useRowDialog } from "@/components/table/useRowDialog";
import { CountryFormDialog } from "./CountryFormDialog";
import { useBulkArchive } from "@/components/table/useBulkArchive";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";

/**
 * All Countries — identity and reach.
 *
 * Create and edit stay a DIALOG here — unlike Users/Content, which moved to
 * their own routes. A country is a short form, and this section keeps its
 * pop-up shape by explicit instruction; what changed is that the dialog now
 * edits IDENTITY ONLY (name, ISO code, artwork, ordering). Currency/exchange
 * lives on the Exchange Rates screen, fees on Shipping Lanes: three short forms
 * instead of one that mixed what a country is called with what it costs to
 * fulfil. The archive confirmation is its own dialog too — a yes/no about a
 * cascade, not a form.
 *
 * `showDate={false}`: `countries` has no `created_at`, so a date filter would
 * be a control that changes nothing. An inert filter is worse than a missing
 * one, because someone will eventually use it to explain a result.
 */
export default function CountriesPage() {
  const { t } = useI18n();
  const router = useAppRouter();
  const create = useDialog();
  const edit = useRowDialog<AdminCountryRow>();
  const remove = useRowDialog<AdminCountryRow>();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = React.useCallback(() => setRefreshKey((k) => k + 1), []);
  const bulkArchive = useBulkArchive<AdminCountryRow>({
    entity: "country",
    permission: "countries.manage",
    onDone: refresh,
  });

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
      {
        key: "cities",
        label: t("col.cities"),
        align: "end",
        render: (c) => <Num>{c.citiesCount}</Num>,
      },
      {
        key: "areas",
        label: t("col.areas"),
        align: "end",
        render: (c) => <Num>{c.areasCount}</Num>,
      },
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
      bulkActions={[bulkArchive.action]}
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
            key: "cities",
            label: t("nav.cities"),
            icon: <EyeIcon />,
            tone: "success",
            onSelect: (c) => router.push(`/cities?countryId=${c.id}`),
            permission: "cities.view",
          },
          {
            key: "edit",
            label: t("act.edit"),
            icon: <EditIcon />,
            tone: "primary",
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
      {bulkArchive.dialog}
    </>
  );
}
