"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { friendlyMessage } from "@/lib/useResource";
import { fetchPurchaseAnalytics, startPurchaseExport, type PurchaseAnalytics, type PurchaseStatus } from "@/lib/api/purchases";
import { ChartCard } from "@/components/analytics/ChartCard";
import { StatusBreakdown } from "@/components/analytics/StatusBreakdown";
import { BarChart, SERIES } from "@/components/charts";
import { ProductsHealthTable, TopProductsTable, TopSuppliersTable } from "@/components/purchases/ProductTables";
import { MoneyFilters } from "@/components/purchases/MoneyFilters";
import { PurchaseMoneyCards, PurchaseStatusCards } from "@/components/purchases/PurchaseStatusStrip";
import { EmptyNote, ExportMenu, money } from "@/components/purchases/ui";

const STATUSES: PurchaseStatus[] = ["pending", "cancelled", "payment_approval", "processing", "finished"];
const compact = (n: number): string => n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
const whole = (n: number): string => n.toLocaleString("en-US");

export default function PurchaseAnalyticsPage() {
  const { t, locale } = useI18n();
  const [data, setData] = React.useState<PurchaseAnalytics | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  // The filter pop-up keeps its values in the URL.
  const params = useSearchParams().toString();
  const query = React.useMemo(() => new URLSearchParams(params), [params]);

  React.useEffect(() => {
    let alive = true;
    fetchPurchaseAnalytics(query)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError(null);
      })
      .catch((e: unknown) => alive && setError(friendlyMessage(e).message));
    return () => {
      alive = false;
    };
  }, [query]);

  const cur = data?.currencyCode ?? "";
  const month = (m: string): string => new Date(`${m}-01T00:00:00`).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB", { month: "short", year: "2-digit" });
  const costs = data === null || data.buying !== null;
  const pays = data === null || data.paid !== null;

  // Every status is listed, zero included; Processing opens into what has arrived.
  const orders = (s: PurchaseStatus): number => data?.byStatus.find((r) => r.status === s)?.orders ?? 0;
  const total = STATUSES.reduce((n, s) => n + orders(s), 0);
  const share = (n: number, of: number): number => (of > 0 ? n / of : 0);
  const part = (key: string, label: string, n: number) => ({ key, statuses: [], label, count: n, share: share(n, orders("processing")) });
  const groups = STATUSES.map((s) => ({
    key: s === "cancelled" ? "purchase_cancelled" : s,
    statuses: [s],
    label: t(`pur.status.${s}`),
    count: orders(s),
    share: share(orders(s), total),
    children:
      s === "processing"
        ? [
            part("none", t("pur.nonReceived"), data?.receivedNone ?? 0),
            part("partial", t("pur.partial"), data?.receivedPartly ?? 0),
            part("full", t("pur.received"), data?.receivedFully ?? 0),
          ]
        : [],
  }));

  return (
    <>
      <MoneyFilters shown={data?.currencyCode}>
        <ExportMenu excelOnly start={(f) => startPurchaseExport("exportPurchaseAnalytics", query, f)} />
      </MoneyFilters>
      {error ? (
        <EmptyNote>{error}</EmptyNote>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="space-y-2.5">
            <PurchaseStatusCards data={data} />
            <PurchaseMoneyCards data={data && { ...data, totalOrders: data.ordersCount, pieces: data.unitsOrdered, piecesReceiving: data.unitsReceiving, piecesReceived: data.unitsReceived }} />
          </div>
          {data?.converted && <p className="text-xs text-[var(--text-muted)]">{t("pur.convertedNote", { cur })}</p>}
          <div className="grid gap-4 xl:grid-cols-2">
            <ChartCard title={t("pur.byMonth")}>
              {data && data.byMonth.length === 0 ? (
                <EmptyNote>{t("pur.noData")}</EmptyNote>
              ) : (
                <BarChart
                  height={270}
                  legend
                  ariaLabel={t("pur.byMonth")}
                  labels={data?.byMonth.map((m) => month(m.month)) ?? []}
                  formatY={compact}
                  formatValue={(n) => (costs || pays ? money(n.toFixed(2), cur) : whole(n))}
                  series={
                    costs || pays
                      ? [
                          ...(costs ? [{ key: "buying", label: t("pur.buying"), values: data?.byMonth.map((m) => Number(m.buying ?? 0)) ?? [], color: SERIES[0] }] : []),
                          ...(pays ? [{ key: "paid", label: t("pur.paid"), values: data?.byMonth.map((m) => Number(m.paid ?? 0)) ?? [], color: SERIES[1] }] : []),
                        ]
                      : [{ key: "orders", label: t("nav.orders"), values: data?.byMonth.map((m) => m.orders) ?? [], color: SERIES[0] }]
                  }
                />
              )}
            </ChartCard>
            <ChartCard title={t("pur.byStatus")}>
              {data && data.byStatus.length === 0 ? (
                <EmptyNote>{t("pur.noData")}</EmptyNote>
              ) : (
                <StatusBreakdown groups={groups} loading={data === null} />
              )}
            </ChartCard>
          </div>
          <div className={cn("grid gap-4 xl:[&_table]:min-w-0", costs && "xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]")}>
            {costs && <ProductsHealthTable query={query} />}
            <TopSuppliersTable rows={data?.topSuppliers ?? []} currency={cur} costs={costs} pays={pays} />
          </div>
          <TopProductsTable rows={data?.topProducts ?? []} costs={costs} />
        </div>
      )}
    </>
  );
}
