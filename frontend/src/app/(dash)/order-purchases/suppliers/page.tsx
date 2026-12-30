"use client";

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { CountryFlag } from "@/lib/flag";
import { notify } from "@/lib/notify";
import {
  deletePurchaseSupplier,
  fetchPurchaseSuppliers,
  restorePurchaseSupplier,
  startPurchaseExport,
  type PurchaseSupplierRow,
} from "@/lib/api/purchases";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, Pill, TrashIcon, TwoLine } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { useRowDialog } from "@/components/table/useRowDialog";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { Icon } from "@/components/shell/icons";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ExportMenu, PageHead, SupplierMark, money, refreshPurchaseOptions, useCan, useCountryName, usePurchaseOptions, useRun } from "@/components/purchases/ui";

export default function PurchaseSuppliersPage() {
  const { t } = useI18n();
  const can = useCan();
  const router = useAppRouter();
  const nameOf = useCountryName();
  const options = usePurchaseOptions();
  const { run } = useRun();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const [count, setCount] = React.useState<number | null>(null);
  // What Export sends. Set before the rows arrive, so it never lags behind the page.
  const [query, setQuery] = React.useState<URLSearchParams | null>(null);
  const remove = useRowDialog<PurchaseSupplierRow>();
  const reload = (): void => {
    refreshPurchaseOptions();
    setRefreshKey((k) => k + 1);
  };

  const load = React.useCallback(async (q: URLSearchParams) => {
    setQuery(q);
    const res = await fetchPurchaseSuppliers(q);
    setCount(res.pageInfo.total);
    return res;
  }, []);

  const columns = React.useMemo<Array<Column<PurchaseSupplierRow>>>(
    () => [
      {
        key: "name",
        label: t("col.name"),
        sortable: true,
        primary: true,
        render: (s) => (
          <span className="inline-flex items-center gap-2 font-medium">
            {s.name}
            {s.archived && <Pill>{t("pur.archived")}</Pill>}
          </span>
        ),
      },
      {
        key: "contact",
        label: t("pur.contact"),
        render: (s) => (
          <span className="flex items-center gap-2.5">
            <SupplierMark name={s.name} logo={s.logo} />
            <TwoLine primary={s.email ?? "—"} secondary={<span dir="ltr">{s.phone ?? "—"}</span>} />
          </span>
        ),
      },
      {
        key: "countries",
        label: t("col.country"),
        render: (s) =>
          s.countries.length ? (
            <span className="grid w-max grid-cols-3 gap-1">
              {s.countries.map((c) => (
                <button key={c.id} type="button" aria-label={nameOf(c)} className="group relative grid h-6 w-7 place-items-center rounded-[var(--radius-sm)]">
                  <CountryFlag code={c.code} size={20} />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-full start-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-xs font-medium shadow-lg group-hover:block group-focus:block rtl:translate-x-1/2"
                  >
                    {nameOf(c)}
                  </span>
                </button>
              ))}
            </span>
          ) : (
            "—"
          ),
      },
      {
        key: "products",
        label: t("pur.products"),
        render: (s) => (
          <span className="flex flex-col items-start gap-1">
            <span className="font-semibold tabular-nums">{s.productsTotal}</span>
            <span className="flex flex-wrap gap-1">
              <Pill tone="warning">{t("pur.processingN", { n: s.productsProcessing })}</Pill>
              <Pill tone="success">{t("pur.finishedN", { n: s.productsFinished })}</Pill>
            </span>
          </span>
        ),
      },
      {
        key: "balance",
        label: t("pur.balance"),
        render: (s) => (
          <span className="flex flex-col items-start gap-1">
            <span className="whitespace-nowrap font-semibold tabular-nums">{money(s.total, s.balanceCurrency)}</span>
            <span className="flex flex-wrap gap-1">
              <Pill tone="warning">{t("pur.credit")} {money(s.credit)}</Pill>
              <Pill tone="success">{t("pur.paid")} {money(s.paid)}</Pill>
            </span>
          </span>
        ),
      },
    ],
    [t, nameOf],
  );

  const filters = React.useMemo<FilterDef[]>(
    () => [
      { key: "search", label: t("pur.search"), kind: "search" },
      {
        key: "countryId",
        label: t("pur.countries"),
        kind: "select",
        searchable: true,
        options: options.countries.map((c) => ({ value: String(c.id), label: nameOf(c) })),
      },
      { key: "currency", label: t("pur.currency"), kind: "select", searchable: true, options: options.currencies.map((c) => ({ value: c, label: c })) },
      { key: "owed", label: t("pur.credit"), kind: "bool" },
      { key: "archived", label: t("pur.archived"), kind: "bool" },
    ],
    [t, options, nameOf],
  );

  const create = (): void => router.push("/order-purchases/suppliers/create");

  return (
    <>
      <PageHead title={t("pur.nav.suppliers")} count={count}>
        {can("purchases.suppliers.manage") && (
          <Button size="sm" onClick={create}>
            {t("pur.addSupplier")}
          </Button>
        )}
      </PageHead>
      <DataTable<PurchaseSupplierRow>
        title={t("pur.nav.suppliers")}
        hideHeader
        toolbarEnd={<ExportMenu excelOnly disabled={!query} start={(f) => startPurchaseExport("exportPurchaseSuppliers", query!, f)} />}
        columns={columns}
        filters={filters}
        load={load}
        refreshKey={refreshKey}
        rowKey={(s) => String(s.id)}
        headerActions={[{ key: "create", label: t("pur.addSupplier"), onSelect: create, permission: "purchases.suppliers.manage" }]}
        rowActions={[
          { key: "delete", label: t("act.delete"), icon: <TrashIcon />, tone: "danger", permission: "purchases.suppliers.manage", hidden: (s) => s.archived, onSelect: remove.show },
          {
            key: "restore",
            label: t("pur.restore"),
            icon: <Icon name="refresh" size={14} />,
            tone: "success",
            permission: "purchases.suppliers.manage",
            hidden: (s) => !s.archived,
            onSelect: (s) =>
              void run(async () => {
                await restorePurchaseSupplier(s.id);
                notify.success(t("pur.saved"));
                reload();
              }),
          },
          { key: "edit", label: t("act.edit"), icon: <EditIcon />, tone: "primary", permission: "purchases.suppliers.manage", hidden: (s) => s.archived, onSelect: (s) => router.push(`/order-purchases/suppliers/${s.id}/edit`) },
          { key: "wallet", label: t("nav.wallet"), icon: <Icon name="wallet" size={14} />, tone: "success", permission: "purchases.wallet.view", onSelect: (s) => router.push(`/order-purchases/suppliers/${s.id}/wallet`) },
        ]}
      />
      <ConfirmDialog
        open={remove.open}
        onClose={remove.close}
        title={t("pur.deleteSupplier")}
        body={t("pur.deleteSupplierBody", { name: remove.row?.name ?? "" })}
        confirmLabel={t("act.delete")}
        tone="danger"
        t={t}
        onConfirm={async () => {
          if (!remove.row) return;
          await deletePurchaseSupplier(remove.row.id);
          notify.success(t("pur.supplierDeleted"));
          reload();
        }}
      />
    </>
  );
}
