"use client";

import * as React from "react";
import { fetchCategories } from "@/lib/api/admin";
import {
  HIDDEN,
  fetchPurchaseProductBreakdown,
  fetchPurchaseProductsHealth,
  type PurchaseAnalytics,
  type PurchaseProductBreakdown,
  type PurchaseProductHealth,
} from "@/lib/api/purchases";
import type { TablePage } from "@/components/table/types";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { friendlyMessage } from "@/lib/useResource";
import { Pill } from "@/components/table/cells";
import { ChartCard } from "@/components/analytics/ChartCard";
import { RankTable, type RankColumn } from "@/components/analytics/RankTable";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { Cover, EmptyNote, StatusTag, ltr, money, useCan } from "./ui";

/** The analytics tables: top suppliers, and e-global's Products Health and Top 25 Products. */

const SHOWN = 10;
const PER_PAGE = 10;

const SIGN: Record<string, string> = { SAR: "\u20C1", USD: "$" };
const cash = (v: string | null, cur: string): string =>
  v === HIDDEN ? HIDDEN : ltr(`${SIGN[cur] ?? cur} ${Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
/** Red at 0 or a loss, orange up to 10%, blue under 17%, green from 17%. */
const pctTone = (n: number): string => (n <= 0 ? "text-danger" : n <= 10 ? "text-warning" : n < 17 ? "text-primary-600 dark:text-primary-400" : "text-success");
function Percent({ value, brackets }: { value: number | string; brackets?: boolean }) {
  if (value === HIDDEN) return <>{HIDDEN}</>;
  // Coloured by the number on screen, so 0.00 is never orange.
  const shown = Number(Number(value).toFixed(2));
  return <span className={pctTone(shown)}>{ltr(brackets ? `(${shown}%)` : `${shown}%`)}</span>;
}
const whole = (n: number): string => n.toLocaleString("en-US");

const TH = "whitespace-nowrap px-2.5 py-3 first:ps-5 last:pe-5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]";
const TD = "px-2.5 py-2.5 align-middle first:ps-5 last:pe-5";
const NUM = "whitespace-nowrap font-mono font-semibold tabular-nums";
const LINK = "text-primary-600 hover:underline dark:text-primary-400";
const FIELD = "h-10 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-[var(--ring)]";

function Table({ head, children }: { head: Array<{ key: string; label: React.ReactNode; end?: boolean }>; children: React.ReactNode }) {
  return (
    <div className="cs-scroll-thin overflow-x-auto">
      <table className="w-full min-w-[720px] border-collapse text-sm">
        <thead>
          <tr className="border-y border-[var(--border)]">
            {head.map((h) => (
              <th key={h.key} className={cn(TH, h.end ? "text-end" : "text-start")}>
                {h.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-[var(--border)]/50 [&>tr:hover]:bg-[var(--surface-muted)]/60 [&>tr:last-child]:border-0">{children}</tbody>
      </table>
    </div>
  );
}

function Product({ name, image, note }: { name: string; image: string | null; note?: string }) {
  return (
    <span className="flex min-w-40 items-center gap-3">
      <Cover src={image} alt={name} size={40} />
      <span className="min-w-0">
        <span dir="auto" className="block font-semibold text-[var(--text)]">{name}</span>
        {note && <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">{note}</span>}
      </span>
    </span>
  );
}

type Supplier = PurchaseAnalytics["topSuppliers"][number];

export function TopSuppliersTable({ rows, currency }: { rows: Supplier[]; currency: string }) {
  const { t } = useI18n();
  // Payments are left out without their permission; hidden amounts are stars.
  const pays = rows.some((r) => r.paid !== null);
  const columns: Array<RankColumn<Supplier>> = [
    {
      key: "name",
      label: t("pur.supplier"),
      render: (r) => (
        <span className="flex flex-col items-start gap-1">
          <span dir="auto" className="font-semibold">{r.name}</span>
          {pays && r.credit !== HIDDEN && (Number(r.credit) > 0 ? <Pill tone="warning">{t("pur.credit")}</Pill> : <Pill tone="success">{t("pur.paid")}</Pill>)}
        </span>
      ),
    },
    {
      key: "orders",
      label: t("nav.orders"),
      render: (r) => (
        <span className="flex flex-col items-start gap-1">
          <Pill tone="info">{t("nav.orders")} {whole(r.orders)}</Pill>
          <Pill tone="warning">{t("pur.products")} {whole(r.products)}</Pill>
        </span>
      ),
    },
    {
      key: "total",
      label: t("pur.totalPayments"),
      // Room for Credit and Paid side by side.
      width: "41%",
      render: (r) => (
        <span className="flex flex-col items-start gap-1">
          <span className="whitespace-nowrap font-semibold tabular-nums">{cash(r.total, currency)}</span>
          {pays && (
            <span className="flex flex-wrap gap-1">
              <Pill tone="warning">{t("pur.credit")} {money(r.credit)}</Pill>
              <Pill tone="success">{t("pur.paid")} {money(r.paid)}</Pill>
            </span>
          )}
        </span>
      ),
    },
    { key: "margin", label: t("pur.margin"), align: "end", render: (r) => <span className={cn("block whitespace-nowrap font-semibold tabular-nums", Number(r.margin) < 0 ? "text-danger" : "text-success")}>{cash(r.margin, currency)}{r.margin !== HIDDEN && <span className="block text-[11px] font-medium"><Percent value={r.marginPercent ?? 0} /></span>}</span> },
  ];
  return (
    <ChartCard title={t("pur.topSuppliers")}>
      <RankTable ranked rows={rows} rowKey={(r) => String(r.supplierId)} empty={t("pur.noData")} columns={columns} className="[&_td]:pe-2 [&_th]:pe-2 [&_td:last-child]:pe-0 [&_th:last-child]:pe-0" />
    </ChartCard>
  );
}

const MEDAL = [
  "border-[#c9971a] bg-gradient-to-br from-[#ffe27a] to-[#d4a017] text-[#5b4300] shadow-[0_2px_8px_-2px_rgba(212,160,23,.6)]",
  "border-[#9aa2a9] bg-gradient-to-br from-[#f1f3f5] to-[#aab1b8] text-[#33383d] shadow-[0_2px_8px_-2px_rgba(140,148,156,.6)]",
  "border-[#a4602a] bg-gradient-to-br from-[#f0b884] to-[#b56a2c] text-[#4a2508] shadow-[0_2px_8px_-2px_rgba(181,106,44,.6)]",
];

export function TopProductsTable({ rows }: { rows: PurchaseAnalytics["topProducts"] }) {
  const { t } = useI18n();
  const [all, setAll] = React.useState(false);
  const more = rows.length - SHOWN;
  return (
    <ChartCard title={t("pur.top25")} description={t("pur.top25Hint")} bodyClassName="px-0 pb-0 sm:px-0">
      {rows.length === 0 ? (
        <EmptyNote>{t("pur.noData")}</EmptyNote>
      ) : (
        <Table
          head={[
            { key: "rank", label: "#" },
            { key: "product", label: t("pur.product") },
            { key: "orders", label: t("nav.orders"), end: true },
            { key: "units", label: t("pur.units"), end: true },
            { key: "selling", label: t("pur.selling"), end: true },
            { key: "buying", label: t("pur.buying"), end: true },
            { key: "profit", label: t("pur.profit"), end: true },
          ]}
        >
          {rows.map((r, i) => {
            const profit = Number(r.margin);
            const percent = Number(r.selling) ? (profit / Number(r.selling)) * 100 : 0;
            return (
              // Hidden, not left out, so a printed page has all of them.
              <tr key={r.productId} className={cn(!all && i >= SHOWN && "hidden print:table-row")}>
                <td className={TD}>
                  <span className={cn("inline-flex size-[30px] items-center justify-center rounded-full border text-[13px] font-bold tabular-nums", MEDAL[i] ?? "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]")}>{i + 1}</span>
                </td>
                <td className={TD}><Product name={r.name} image={r.image} /></td>
                <td className={cn(TD, NUM, "text-end")}>{whole(r.orders)}</td>
                <td className={cn(TD, NUM, "text-end")}>{whole(r.units)}</td>
                <td className={cn(TD, NUM, "text-end")}>{cash(r.selling, r.currencyCode)}</td>
                <td className={cn(TD, NUM, "text-end")}>{cash(r.buying, r.currencyCode)}</td>
                <td className={cn(TD, NUM, "text-end", profit > 0 ? "text-success" : profit < 0 ? "text-danger" : "text-[var(--text-muted)]")}>
                  {cash(r.margin, r.currencyCode)} {r.margin !== HIDDEN && <span className="text-xs"><Percent value={percent} brackets /></span>}
                  {r.converted && <span className="block font-sans text-[10.5px] font-medium text-[var(--text-muted)]">{t("pur.convertedTo", { cur: r.currencyCode })}</span>}
                </td>
              </tr>
            );
          })}
        </Table>
      )}
      {more > 0 && (
        <div className="border-t border-[var(--border)] py-3 text-center print:hidden">
          <button type="button" onClick={() => setAll((v) => !v)} className={cn(LINK, "text-sm font-semibold")}>
            {all ? t("pur.showLess") : t("pur.showMore", { n: more })}
          </button>
        </div>
      )}
    </ChartCard>
  );
}

type Popup = { row: PurchaseProductHealth; show: "orders" | "suppliers" | "buying" | "selling" };

/** `query` is the page's filters; the search, category, margin and order are the table's own. */
export function ProductsHealthTable({ query }: { query: URLSearchParams }) {
  const { t, locale } = useI18n();
  // A filter or an order by a hidden margin would give it away.
  const costs = useCan()("purchases.costs.view");
  const [typed, setTyped] = React.useState({ search: "", max: "" });
  const [applied, setApplied] = React.useState(typed);
  const [category, setCategory] = React.useState("");
  const [asc, setAsc] = React.useState(true);
  const [page, setPage] = React.useState(1);
  const [data, setData] = React.useState<TablePage<PurchaseProductHealth> | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [categories, setCategories] = React.useState<Array<{ value: string; label: string }>>([]);
  const [popup, setPopup] = React.useState<Popup | null>(null);

  React.useEffect(() => {
    fetchCategories(new URLSearchParams({ page: "1", perPage: "100" }))
      .then((r) => setCategories(r.rows.map((c) => ({ value: String(c.id), label: locale === "ar" ? c.nameAr : c.nameEn }))))
      .catch(() => undefined);
  }, [locale]);

  React.useEffect(() => {
    if (typed === applied) return;
    const timer = setTimeout(() => {
      setApplied(typed);
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [typed, applied]);

  // New page filters start again from the first page.
  const [seen, setSeen] = React.useState(query);
  if (seen !== query) {
    setSeen(query);
    setPage(1);
  }

  React.useEffect(() => {
    let alive = true;
    const q = new URLSearchParams(query);
    q.set("page", String(page));
    q.set("perPage", String(PER_PAGE));
    q.set("dir", asc ? "asc" : "desc");
    if (applied.search.trim()) q.set("productSearch", applied.search.trim());
    if (category) q.set("categoryId", category);
    // A half-typed number ("-") is no limit yet.
    if (applied.max !== "" && Number.isFinite(Number(applied.max))) q.set("maxMargin", String(Math.min(100, Number(applied.max))));
    fetchPurchaseProductsHealth(q)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError(null);
      })
      .catch((e: unknown) => alive && setError(friendlyMessage(e).message));
    return () => {
      alive = false;
    };
  }, [query, applied, category, asc, page]);

  const info = data?.pageInfo;
  const any = { value: "", label: t("pur.allCategories") };
  return (
    <ChartCard title={t("pur.health")} description={costs ? t("pur.healthHint") : undefined} bodyClassName="px-0 pb-0 sm:px-0">
      <div className="flex flex-wrap items-center gap-2 px-4 pb-3 sm:px-5">
        <input type="search" maxLength={120} value={typed.search} onChange={(e) => setTyped((v) => ({ ...v, search: e.target.value }))} placeholder={t("pur.searchProduct")} aria-label={t("pur.searchProduct")} className={cn(FIELD, "w-48")} />
        <div className="w-52">
          <Select
            aria-label={t("col.category")}
            options={[any, ...categories]}
            value={categories.find((c) => c.value === category) ?? any}
            onChange={(o) => {
              setCategory(o?.value ?? "");
              setPage(1);
            }}
          />
        </div>
        {costs && <label className="ms-auto flex items-center gap-2 text-xs text-[var(--text-muted)]">
          {t("pur.margin")} ≤
          <input type="number" step="0.1" max={100} value={typed.max} onChange={(e) => setTyped((v) => ({ ...v, max: e.target.value }))} placeholder={t("orders.tab.all")} className={cn(FIELD, "w-20 text-center text-[var(--text)]")} />
          %
        </label>}
      </div>
      {error ? (
        <EmptyNote>{error}</EmptyNote>
      ) : data?.rows.length === 0 ? (
        <EmptyNote>{t("pur.noData")}</EmptyNote>
      ) : (
        <Table
          head={[
            { key: "product", label: t("pur.product") },
            { key: "orders", label: t("nav.orders"), end: true },
            { key: "suppliers", label: t("pur.nav.suppliers") },
            { key: "buying", label: t("pur.buying"), end: true },
            { key: "selling", label: t("pur.selling"), end: true },
            {
              key: "margin",
              end: true,
              label: !costs ? t("pur.margin") : (
                <button
                  type="button"
                  onClick={() => {
                    setAsc((v) => !v);
                    setPage(1);
                  }}
                  className="inline-flex items-center gap-1 uppercase hover:text-primary-600"
                >
                  {t("pur.margin")} <span aria-hidden="true">{asc ? "▲" : "▼"}</span>
                </button>
              ),
            },
          ]}
        >
          {(data?.rows ?? []).map((r) => {
            const open = (show: Popup["show"]) => () => setPopup({ row: r, show });
            return (
              <tr key={r.productId}>
                <td className={TD}><Product name={r.name} image={r.image} note={(locale === "ar" ? r.categoryAr : r.categoryEn) ?? "—"} /></td>
                <td className={cn(TD, "text-end")}><button type="button" onClick={open("orders")} className={cn(LINK, NUM)}>{whole(r.orders)}</button></td>
                <td className={TD}>
                  <span dir="auto">{r.suppliers[0] ?? "—"}</span>
                  {r.suppliers.length > 1 && <button type="button" onClick={open("suppliers")} className="ms-1.5 font-medium text-[var(--text-muted)] hover:underline">+{r.suppliers.length - 1}</button>}
                </td>
                <td className={cn(TD, "text-end")}>{r.buying === HIDDEN ? HIDDEN : <button type="button" onClick={open("buying")} className={cn(LINK, NUM)}>{cash(r.buying, r.currencyCode)}</button>}</td>
                <td className={cn(TD, "text-end")}><button type="button" onClick={open("selling")} className={cn(LINK, NUM)}>{cash(r.selling, r.currencyCode)}</button></td>
                <td className={cn(TD, NUM, "text-end")}>
                  <Percent value={r.marginPercent} />
                  {r.margin !== HIDDEN && <span className="block text-[11px] font-medium text-[var(--text-muted)]">{cash(r.margin, r.currencyCode)}</span>}
                </td>
              </tr>
            );
          })}
        </Table>
      )}
      {info && info.totalPages > 1 && !error && (
        <div className="flex items-center justify-end gap-2 px-4 py-3 text-xs text-[var(--text-muted)] sm:px-5">
          <Button size="sm" variant="outline" disabled={info.page <= 1} onClick={() => setPage(info.page - 1)}>{t("pur.prev")}</Button>
          {t("pur.pageOf", { n: info.page, of: info.totalPages })}
          <Button size="sm" variant="outline" disabled={info.page >= info.totalPages} onClick={() => setPage(info.page + 1)}>{t("common.next")}</Button>
        </div>
      )}
      {popup && <BreakdownDialog key={popup.row.productId} popup={popup} query={query} onClose={() => setPopup(null)} />}
    </ChartCard>
  );
}

function BreakdownDialog({ popup, query, onClose }: { popup: Popup; query: URLSearchParams; onClose: () => void }) {
  const { t } = useI18n();
  const [data, setData] = React.useState<PurchaseProductBreakdown | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const { show, row } = popup;
  const id = row.productId;
  React.useEffect(() => {
    let alive = true;
    const q = new URLSearchParams(query);
    q.set("productId", String(id));
    fetchPurchaseProductBreakdown(q)
      .then((d) => alive && setData(d))
      .catch((e: unknown) => alive && setError(friendlyMessage(e).message));
    return () => {
      alive = false;
    };
  }, [id, query]);

  const label = { orders: t("nav.orders"), suppliers: t("pur.nav.suppliers"), buying: t("pur.buying"), selling: t("pur.selling") }[show];
  const head = show === "suppliers" ? [t("pur.supplier"), t("pur.buying"), t("pur.selling")] : show === "orders" ? [t("pur.order"), t("col.status"), t("pur.margin")] : [t("pur.order"), label];
  const cells: Array<{ key: string; cols: React.ReactNode[] }> =
    show === "suppliers"
      ? (data?.suppliers ?? []).map((s, i) => ({ key: String(i), cols: [s.supplier, cash(s.buying, s.currencyCode), cash(s.selling, s.currencyCode)] }))
      : (data?.orders ?? []).map((o) => ({
          key: o.orderId,
          cols: show === "orders" ? [o.ref, <StatusTag key="s" status={o.status} />, <Percent key="p" value={o.marginPercent} />] : [o.ref, cash(o[show], o.currencyCode)],
        }));
  return (
    <Modal open onClose={onClose} loading={!data && !error} title={`${label}: ${row.name}`}>
      {error ? (
        <EmptyNote>{error}</EmptyNote>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[var(--border)]">{head.map((h) => <th key={h} className="px-2 py-2 text-start text-xs font-semibold text-[var(--text-muted)]">{h}</th>)}</tr>
          </thead>
          <tbody>
            {cells.map((c) => (
              <tr key={c.key} className="border-b border-[var(--border)]/50 last:border-0">{c.cols.map((v, i) => <td key={i} className="px-2 py-2">{v}</td>)}</tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}
