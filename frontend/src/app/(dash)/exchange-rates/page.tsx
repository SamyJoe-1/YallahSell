"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, FlagCell, Num, Pill, StatusPill } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { fetchCountries, type AdminCountryRow } from "@/lib/api/admin";
import { useI18n } from "@/lib/i18n";
import { useRowDialog } from "@/components/table/useRowDialog";
import { notify } from "@/lib/notify";
import { syncExchangeRates } from "@/lib/api/admin-mutations";
import { ExchangeRateFormDialog } from "./ExchangeRateFormDialog";
import { ExchangeRateHistoryDialog } from "./ExchangeRateHistoryDialog";
import { trimRate } from "./rateFormat";

function HistoryIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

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
  const [history, setHistory] = React.useState<{ countryId?: number; title: string } | null>(
    null,
  );
  const [syncing, setSyncing] = React.useState(false);

  // Pull live rates now. The scheduled job does the same twice a day; this is
  // the manual trigger. A second click while one is in flight is ignored.
  const sync = React.useCallback(async (): Promise<void> => {
    if (syncing) return;
    setSyncing(true);
    try {
      const r = await syncExchangeRates();
      if (!r.ok) notify.error(r.message);
      else notify.success(r.message);
      if (r.notes.length > 0) notify.warning(r.notes.join("\n"));
      if (r.updated > 0) refresh();
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "Sync failed.");
    } finally {
      setSyncing(false);
    }
  }, [syncing, refresh]);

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
            {c.currencySymbol ?? c.currencyCode} {trimRate(c.exchangeRate)}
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
        render: (c) => <Num>$ {trimRate(c.usdPerUnit)}</Num>,
      },
      {
        key: "rateUpdatedAt",
        label: t("col.lastUpdate"),
        // Not server-sortable: the column is a nullable timestamp and
        // COUNTRY_SORTS has no entry for it; with 9 rows a sort adds nothing.
        render: (c) =>
          c.rateUpdatedAt ? (
            <time
              dateTime={c.rateUpdatedAt}
              suppressHydrationWarning
              className="whitespace-nowrap text-xs text-[var(--text-body)]"
            >
              {new Date(c.rateUpdatedAt).toLocaleString(undefined, {
                year: "numeric",
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </time>
          ) : (
            <span className="text-xs text-[var(--text-muted)]">—</span>
          ),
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
        headerActions={[
          {
            key: "sync",
            label: syncing ? t("act.syncing") : t("act.syncRates"),
            variant: "primary",
            onSelect: () => void sync(),
            permission: "exchangeRates.manage",
          },
          {
            key: "history",
            label: t("act.history"),
            variant: "outline",
            onSelect: () => setHistory({ title: t("page.rates") }),
            permission: "exchangeRates.manage",
          },
        ]}
        rowActions={[
          {
            key: "history",
            label: t("act.history"),
            icon: <HistoryIcon />,
            tone: "default",
            onSelect: (c) =>
              setHistory({ countryId: Number(c.id), title: `${c.name} · ${c.currencyCode}` }),
            permission: "exchangeRates.manage",
          },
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

      <ExchangeRateHistoryDialog
        open={history !== null}
        countryId={history?.countryId}
        title={history?.title ?? ""}
        onClose={() => setHistory(null)}
      />
    </>
  );
}
