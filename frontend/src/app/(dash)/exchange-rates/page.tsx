"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, FlagCell, Num, Pill, StatusPill } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { fetchCountries, type AdminCountryRow } from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";
import { useRowDialog } from "@/components/table/useRowDialog";
import { ExchangeRateFormDialog } from "./ExchangeRateFormDialog";

/**
 * Exchange Rate — the same six rows as All Countries, read as currency.
 *
 * Same query, same row type, different columns. Two backend resolvers returning
 * two shapes of the same records would be two things to keep in agreement for
 * no gain; the difference between these pages is genuinely only which facts are
 * worth a column, which is exactly what a column array is for.
 *
 * Both directions of the rate are shown because both get used — pricing thinks
 * in "local per USD", settlement thinks in "USD per local" — and a reader who
 * has to invert it mentally will eventually invert it wrongly.
 */
export default function ExchangeRatesPage() {
  const { t } = useI18n();
  const edit = useRowDialog<AdminCountryRow>();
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
      {
        key: "currency",
        sortable: true,
        label: t("col.currency"),
        render: (c) => (
          <span className="text-xs font-semibold">
            {c.currencyCode}
            {c.currencySymbol ? ` ${c.currencySymbol}` : ""}
          </span>
        ),
      },
      {
        key: "rate",
        sortable: true,
        label: t("col.ratePerUsd"),
        align: "end",
        render: (c) => (
          <Num>
            {c.currencySymbol ?? c.currencyCode} {c.exchangeRate}
          </Num>
        ),
      },
      {
        key: "usdPerUnit",
        sortable: true,
        label: t("col.usdPerUnit"),
        align: "end",
        // Inverted server-side with Decimal, including the divide-by-zero case.
        // Two screens dividing by a rate is two chances to render Infinity.
        render: (c) => <Num>$ {c.usdPerUnit}</Num>,
      },
      {
        key: "products",
        sortable: true,
        label: t("col.products"),
        align: "end",
        secondary: true,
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
      { key: "search", label: t("table.filters"), kind: "search", placeholder: "country, currency…" },
      { key: "active", label: t("col.active"), kind: "bool" },
    ],
    [t],
  );

  return (
    <>
      <DataTable<AdminCountryRow>
        title={t("page.rates")}
        exportKind="countries"
        columns={columns}
        filters={filters}
        rowKey={(c) => c.id}
        load={fetchCountries}
        showDate={false}
        refreshKey={refreshKey}
        rowActions={[
          {
            key: "edit",
            label: t("act.edit"),
            icon: <EditIcon />,
            tone: "primary",
            // Synchronous. The row is already in memory from the table, so
            // the dialog paints populated on the next frame — nothing to
            // await.
            onSelect: edit.show,
            permission: "exchangeRates.manage",
          },
        ]}
      />

      <ExchangeRateFormDialog
        open={edit.open}
        row={edit.row}
        onClose={edit.close}
        onSaved={refresh}
      />
    </>
  );
}
