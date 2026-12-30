"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import { friendlyMessage } from "@/lib/useResource";
import { toAbsolute } from "@/lib/api/media";
import {
  fetchPurchasePayments,
  fetchPurchaseWallet,
  startPurchaseExport,
  type PurchasePayment,
  type PurchaseWallet,
} from "@/lib/api/purchases";
import { Segmented } from "@/components/analytics/ChartCard";
import { StatCard } from "@/components/analytics/StatCard";
import { DataTable } from "@/components/table/DataTable";
import { Pill } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { useOrderPanels } from "./OrderPanels";
import { Icon } from "@/components/shell/icons";
import { OrdersTable, idsQuery, useOrderFilters } from "./OrdersTable";
import { EmptyNote, ExportMenu, money, shortDate, useCan, usePurchaseOptions } from "./ui";

/** The company's wallet, or one supplier's: three balances, orders and payments. */
export function WalletView({ supplierId, defaultCurrency }: { supplierId?: number; defaultCurrency?: string }) {
  const { t } = useI18n();
  const can = useCan();
  const { suppliers, currencies } = usePurchaseOptions();
  const [picked, setPicked] = React.useState("");
  const [wallet, setWallet] = React.useState<PurchaseWallet | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [version, setVersion] = React.useState(0);
  const [picking, setPicking] = React.useState(false);
  const orders = can("purchases.orders.view");
  const payments = can("purchases.payments.view");
  const [tab, setTab] = React.useState<"orders" | "payments">(orders ? "orders" : "payments");

  // The filter pop-up keeps every filter in the URL. The cards, both tabs and the
  // export read the same ones, so they always speak of the same orders.
  const params = useSearchParams();
  const filtered = [...params]
    .filter(([k]) => !["page", "perPage", "sort", "dir", ...(supplierId ? ["supplierIds"] : [])].includes(k))
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");
  // One supplier on screen: his page, or the only one picked in the filter.
  const picks = params.getAll("supplierIds");
  const only = supplierId ? String(supplierId) : picks.length === 1 ? picks[0] : "";
  // Until another is picked: the filtered currency, or the one of the supplier on screen.
  const currency = picked || params.get("currency") || defaultCurrency || suppliers.find((s) => String(s.id) === only)?.currencyCode || "";

  const query = React.useMemo(() => {
    const q = new URLSearchParams(filtered);
    if (supplierId) q.set("supplierId", String(supplierId));
    if (currency) q.set("showIn", currency);
    return q;
  }, [filtered, supplierId, currency]);
  const base = React.useMemo(() => new URLSearchParams(supplierId ? { supplierIds: String(supplierId) } : {}), [supplierId]);
  const changed = React.useCallback(() => setVersion((v) => v + 1), []);

  React.useEffect(() => {
    let alive = true;
    fetchPurchaseWallet(query)
      .then((w) => {
        if (!alive) return;
        setWallet(w);
        setError(null);
      })
      .catch((e: unknown) => alive && setError(friendlyMessage(e).message));
    return () => {
      alive = false;
    };
  }, [query, version]);

  const show = (v?: string): string => (wallet ? money(v, wallet.currencyCode) : "…");
  const tools = (
    <>
      <Button size="sm" variant="outline" onClick={() => setPicking(true)}>
        <Icon name="coins" size={14} />
        {t("pur.changeCurrency")}
      </Button>
    </>
  );
  // End of the row: the tabs, then Export.
  const end = (ids: string[]) => (
    <>
      {orders && payments && (
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "orders", label: t("nav.orders") },
            { value: "payments", label: t("pur.payments") },
          ]}
        />
      )}
      <ExportMenu excelOnly start={(f) => (ids.length ? startPurchaseExport("exportPurchaseOrders", idsQuery(ids), f) : startPurchaseExport("exportPurchaseWallet", query, f))} />
    </>
  );
  const shown = wallet?.currencyCode ?? currency;
  return (
    <>
      {error ? (
        <EmptyNote>{error}</EmptyNote>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard hasDelta={false} tone="brand" label={t("pur.totalPayments")} value={show(wallet?.total)} />
          <StatCard hasDelta={false} tone="success" label={t("pur.paid")} value={show(wallet?.paid)} />
          <StatCard hasDelta={false} tone="amber" label={t("pur.credit")} value={show(wallet?.credit)} />
        </div>
      )}
      {wallet?.converted && <p className="mt-2 text-xs text-[var(--text-muted)]">{t("pur.convertedNote", { cur: wallet.currencyCode })}</p>}
      <div className="mt-4">
        {tab === "orders" && orders && <OrdersTable wallet base={base} title={t("nav.orders")} onChanged={changed} toolbarStart={tools} toolbarEnd={end} />}
        {tab === "payments" && payments && <PaymentsTable base={base} oneSupplier={supplierId !== undefined} onChanged={changed} toolbarStart={tools} toolbarEnd={end([])} />}
        {!orders && !payments && <div className="flex gap-2">{tools}{end([])}</div>}
      </div>
      <Modal open={picking} onClose={() => setPicking(false)} size="sm" title={t("pur.changeCurrency")}>
        <Select
          aria-label={t("pur.currency")}
          options={currencies.map((c) => ({ value: c, label: c }))}
          value={shown ? { value: shown, label: shown } : null}
          onChange={(o) => {
            setPicked(o?.value ?? "");
            setPicking(false);
          }}
        />
      </Modal>
    </>
  );
}

function PaymentsTable({ base, oneSupplier, onChanged, toolbarStart, toolbarEnd }: { base: URLSearchParams; oneSupplier: boolean; onChanged: () => void; toolbarStart: React.ReactNode; toolbarEnd: React.ReactNode }) {
  const { t } = useI18n();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const panels = useOrderPanels(() => {
    setRefreshKey((k) => k + 1);
    onChanged();
  });
  const openPanel = panels.open;
  const load = React.useCallback(
    (q: URLSearchParams) => {
      base.forEach((v, k) => q.set(k, v));
      return fetchPurchasePayments(q);
    },
    [base],
  );
  const columns = React.useMemo<Array<Column<PurchasePayment>>>(() => {
    const all: Array<Column<PurchasePayment> | false> = [
      { key: "paidAt", label: t("pur.date"), sortable: true, primary: true, render: (p) => <span className="whitespace-nowrap text-xs">{shortDate(p.paidAt)}</span> },
      {
        key: "order",
        label: t("pur.order"),
        render: (p) => (
          <button type="button" onClick={() => openPanel(p.orderId, "payments")} className="font-semibold text-primary-600 hover:underline dark:text-primary-300">
            {p.orderRef}
          </button>
        ),
      },
      !oneSupplier && { key: "supplier", label: t("pur.supplier"), render: (p) => p.supplierName ?? "—" },
      {
        key: "kind",
        label: t("pur.type"),
        render: (p) => (
          <span className="inline-flex gap-1">
            <Pill tone={p.kind === "paid" ? "success" : "warning"}>{t(`pur.${p.kind}`)}</Pill>
            {p.voidedAt && <Pill tone="danger">{t("pur.voided")}</Pill>}
          </span>
        ),
      },
      {
        key: "amount",
        label: t("pur.amount"),
        align: "end",
        render: (p) => <span className={cn("whitespace-nowrap font-semibold tabular-nums", p.voidedAt && "text-[var(--text-muted)] line-through")}>{money(p.amount, p.currencyCode)}</span>,
      },
      { key: "reference", label: t("pur.reference"), render: (p) => (p.reference ? <span dir="ltr">{p.reference}</span> : "—") },
      {
        key: "files",
        label: t("pur.proof"),
        render: (p) =>
          p.files.length ? (
            <span className="flex flex-col">
              {p.files.map((f) => (
                <a key={f.url} href={toAbsolute(f.url)} target="_blank" rel="noreferrer" className="max-w-40 truncate text-xs text-primary-600 hover:underline dark:text-primary-300">
                  {f.name}
                </a>
              ))}
            </span>
          ) : (
            "—"
          ),
      },
      { key: "by", label: t("pur.createdBy"), secondary: true, render: (p) => p.by ?? "—" },
    ];
    return all.filter((c): c is Column<PurchasePayment> => c !== false);
  }, [t, oneSupplier, openPanel]);
  const orderFilters = useOrderFilters({ oneSupplier });
  const filters = React.useMemo<FilterDef[]>(
    () => [
      ...orderFilters,
      { key: "kind", label: t("pur.paymentType"), kind: "select", options: (["paid", "credit"] as const).map((k) => ({ value: k, label: t(`pur.${k}`) })) },
      { key: "voided", label: t("pur.voided"), kind: "bool" },
    ],
    [t, orderFilters],
  );
  return (
    <>
      <DataTable<PurchasePayment> title={t("pur.payments")} hideHeader toolbarStart={toolbarStart} toolbarEnd={toolbarEnd} columns={columns} filters={filters} load={load} refreshKey={refreshKey} rowKey={(p) => p.id} />
      {panels.element}
    </>
  );
}
