"use client";

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import {
  bulkPurchaseOrders,
  deletePurchaseOrder,
  fetchPurchaseOrders,
  fetchPurchaseProducts,
  startPurchaseExport,
  type PurchaseBulkAction,
  type PurchaseBulkResult,
  type PurchaseOrderRow,
  type PurchaseResetType,
  type PurchaseStatus,
} from "@/lib/api/purchases";
import { useSearchParams } from "next/navigation";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { Icon } from "@/components/shell/icons";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, EyeIcon, Pill, TONE_CLASS, TrashIcon, TwoLine } from "@/components/table/cells";
import type { BulkAction, Column, FilterDef, FilterOption } from "@/components/table/types";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useImpact } from "./ImpactDialog";
import { ResetPicker, useOrderPanels, type OrderPanel, MOVE_VARIANT } from "./OrderPanels";
import { PurchaseStatusStrip, cardFilter } from "./PurchaseStatusStrip";
import { StockDialog } from "./StockDialog";
import { TotalsForm } from "./OrderEditor";
import {
  CopyRef,
  Cover,
  DeadlineTag,
  ExportMenu,
  PayTag,
  StatusTag,
  canEditMoney,
  money,
  shortDate,
  useCan,
  useCountryName,
  usePurchaseOptions,
  useRun,
  Name,
  ltr,
} from "./ui";

const MAX_BULK = 200;
/** The first 18 characters of a product name; the full one is in the tooltip. */
const cut18 = (name: string): string => (Array.from(name).length > 18 ? `${Array.from(name).slice(0, 18).join("")}…` : name);
/** An export of exactly these orders. */
export const idsQuery = (ids: string[]): URLSearchParams => new URLSearchParams(ids.map((id) => ["ids", id]));
const STATUSES: PurchaseStatus[] = ["pending", "payment_approval", "processing", "finished", "cancelled"];
type BulkAsk = "status" | "reset";

/** The filters that pick orders: the orders table's, and the wallet's payments of the same orders. */
export function useOrderFilters({ status, oneSupplier }: { status?: PurchaseStatus; oneSupplier?: boolean }): FilterDef[] {
  const { t } = useI18n();
  const nameOf = useCountryName();
  const options = usePurchaseOptions();
  // Product names behind the ids in the URL, so a filter chip never shows a number.
  const [names] = React.useState(() => new Map<string, string>());
  const loadProducts = React.useCallback(async (q: string): Promise<FilterOption[]> => {
    const res = await fetchPurchaseProducts(new URLSearchParams({ page: "1", perPage: "25", search: q }));
    return res.rows.map((p) => {
      names.set(String(p.id), p.title);
      return { value: String(p.id), label: p.title };
    });
  }, [names]);

  return React.useMemo<FilterDef[]>(() => {
    const country = options.countries.map((c) => ({ value: String(c.id), label: nameOf(c) }));
    const all: Array<FilterDef | false> = [
      { key: "search", label: t("pur.search"), kind: "search", placeholder: t("pur.searchHint") },
      !status && { key: "statuses", label: t("col.status"), kind: "tagselect", placeholder: t("table.any"), options: STATUSES.map((s) => ({ value: s, label: t(`pur.status.${s}`) })) },
      { key: "payments", label: t("pur.payment"), kind: "tagselect", placeholder: t("table.any"), options: (["unset", "credit", "paid"] as const).map((s) => ({ value: s, label: t(`pur.pay.${s}`) })) },
      !oneSupplier && { key: "supplierIds", label: t("pur.supplier"), kind: "tagselect", placeholder: t("table.any"), options: options.suppliers.map((s) => ({ value: String(s.id), label: s.name })) },
      { key: "productIds", label: t("col.product"), kind: "asyncmultiselect", inlineCell: true, loadOptions: loadProducts, resolveLabel: (v) => names.get(v) },
      { key: "type", label: t("pur.type"), kind: "select", options: (["dropshipping", "service", "cold"] as const).map((k) => ({ value: k, label: t(`pur.kind.${k}`) })) },
      { key: "receiving", label: t("pur.receiving"), kind: "select", options: [{ value: "none", label: t("pur.notReceived") }, { value: "partial", label: t("pur.partial") }, { value: "full", label: t("pur.fully") }] },
      { key: "notInStock", label: t("pur.notInStock"), kind: "bool" },
      { key: "deadline", label: t("pur.deadline"), kind: "select", options: [{ value: "overdue", label: t("pur.overdue") }, { value: "soon", label: t("pur.soon") }, { value: "none", label: t("pur.noDeadline") }] },
      { key: "fromCountryId", label: t("pur.fromCountry"), kind: "select", searchable: true, options: country },
      { key: "toCountryId", label: t("pur.toCountry"), kind: "select", searchable: true, options: country },
      { key: "transport", label: t("pur.transport"), kind: "select", options: (["air", "sea", "land"] as const).map((v) => ({ value: v, label: t(`pur.transport.${v}`) })) },
      { key: "currency", label: t("pur.currency"), kind: "select", searchable: true, options: options.currencies.map((c) => ({ value: c, label: c })) },
      // The first one is what the date window reads until another is picked.
      { key: "dateField", label: t("pur.dateField"), kind: "select", options: (["created", "finished", "updated", "deadline"] as const).map((v) => ({ value: v, label: t(`pur.dateType.${v}`) })) },
    ];
    return all.filter((f): f is FilterDef => f !== false);
  }, [t, options, nameOf, status, oneSupplier, names, loadProducts]);
}

/**
 * The orders list. `status` is the sidebar's slice. Inside a wallet (`wallet`)
 * the page above owns the title and the supplier, passed in `base`.
 */
export function OrdersTable({ status, base, title, wallet, onChanged, toolbarStart, toolbarEnd }: { status?: PurchaseStatus; base?: URLSearchParams; title: string; wallet?: boolean; onChanged?: () => void; toolbarStart?: React.ReactNode; toolbarEnd?: React.ReactNode | ((selectedIds: string[]) => React.ReactNode) }) {
  const { t } = useI18n();
  const can = useCan();
  const router = useAppRouter();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const card = useSearchParams().get("cards");
  // The list's filters without paging and without the card: what the cards count.
  const [filtered, setFiltered] = React.useState<string | null>(null);
  // What Export sends. Set before the rows arrive, so it never lags behind the page.
  const [query, setQuery] = React.useState<URLSearchParams | null>(null);
  const supplierId = base?.get("supplierIds");
  const reload = React.useCallback(() => {
    setRefreshKey((k) => k + 1);
    onChanged?.();
  }, [onChanged]);
  const panels = useOrderPanels(reload);
  const openPanel = panels.open;
  const { ask: askImpact, element: warning } = useImpact();
  const [ask, setAsk] = React.useState<{ kind: BulkAsk; rows: PurchaseOrderRow[] } | null>(null);
  const [stockIds, setStockIds] = React.useState<string[]>([]);
  const [result, setResult] = React.useState<PurchaseBulkResult | null>(null);
  const { busy, run } = useRun();

  const load = React.useCallback(
    async (input: URLSearchParams) => {
      const counted = new URLSearchParams(input);
      ["page", "perPage", "sort", "dir"].forEach((k) => counted.delete(k));
      setFiltered(counted.toString());
      const q = cardFilter(card, input);
      if (status && !card && !q.has("statuses")) q.append("statuses", status);
      base?.forEach((v, k) => q.set(k, v));
      if (wallet) q.set("wallet", "true");
      setQuery(q);
      return fetchPurchaseOrders(q);
    },
    [status, base, wallet, card],
  );

  const bulk = async (rows: PurchaseOrderRow[], action: PurchaseBulkAction, extra: Partial<Parameters<typeof bulkPurchaseOrders>[0]> = {}): Promise<void> => {
    const ok = await run(async () => {
      const r = await bulkPurchaseOrders({ ids: rows.slice(0, MAX_BULK).map((x) => x.id), action, idemKey: crypto.randomUUID(), ...extra });
      if (r.done.length) notify.success(t("pur.bulkDone", { n: r.done.length }));
      if (r.skipped.length) setResult(r);
    });
    if (ok) setAsk(null);
    reload();
  };

  /** What happens to the money is asked first. An order nobody counts has none. */
  const remove = async (rows: PurchaseOrderRow[]): Promise<void> => {
    const counted = rows.some((o) => o.counted);
    const totals = await askImpact({
      title: rows.length === 1 ? t("pur.deleteOrder", { ref: rows[0].ref }) : t("pur.deleteOrders", { n: rows.length }),
      question: counted ? t("pur.deleteAsk") : undefined,
      update: counted ? { label: t("pur.deleteAll"), text: t("pur.deleteAllText") } : { label: t("act.delete"), text: t("pur.deletePlain") },
      // One that is already deleted has only its money left to remove.
      keep: rows.some((o) => o.counted && !o.deleted) ? { label: t("pur.deleteKeep"), text: t("pur.deleteKeepText") } : undefined,
    });
    if (!totals) return;
    if (rows.length > 1) return bulk(rows, "delete", { totals });
    if (await run(async () => void (await deletePurchaseOrder(rows[0].id, totals)))) notify.success(t("pur.saved"));
    reload();
  };

  const columns = React.useMemo<Array<Column<PurchaseOrderRow>>>(
    () => [
      {
        key: "id",
        label: t("col.id"),
        sortable: true,
        primary: true,
        render: (o) => (
          <span className="flex flex-col items-start gap-1">
            <CopyRef value={o.ref} />
            <DeadlineTag order={o} />
          </span>
        ),
      },
      {
        key: "supplier",
        label: t("pur.supplier"),
        sortable: true,
        render: (o) => (
          <span className="flex flex-col items-start gap-1">
            <Name className="max-w-32 font-medium 2xl:max-w-44">{o.supplierName ?? "—"}</Name>
            <PayTag order={o} plain />
          </span>
        ),
      },
      {
        key: "product",
        label: t("col.product"),
        render: (o) =>
          o.firstProduct ? (
            <span className="flex items-center gap-2">
              <Cover src={o.firstImage} alt={o.firstProduct} size={34} />
              <TwoLine primary={<span dir="auto" title={o.firstProduct}>{cut18(o.firstProduct)}</span>} secondary={o.firstSku ?? undefined} />
              {o.productsCount > 1 && (
                <button
                  type="button"
                  onClick={() => openPanel(o.id, "list")}
                  title={t("pur.more", { n: o.productsCount - 1 })}
                  className="grid h-7 min-w-7 shrink-0 place-items-center rounded-full bg-primary-500/10 px-1 text-[11px] font-bold tabular-nums text-primary-600 transition-colors hover:bg-primary-500/20 dark:text-primary-300"
                >
                  {ltr(`+${o.productsCount - 1}`)}
                </button>
              )}
            </span>
          ) : (
            "—"
          ),
      },
      wallet
        ? {
            key: "owed",
            label: t("pur.totalPayments"),
            render: (o) => (
              <span className="flex flex-col items-start gap-1">
                <span className="whitespace-nowrap font-semibold tabular-nums">{money(o.owed, o.currencyCode)}</span>
                <span className="flex gap-1">
                  <Pill tone="success">{money(o.paid, o.currencyCode)}</Pill>
                  <Pill tone="warning">{money(o.remaining, o.currencyCode)}</Pill>
                </span>
              </span>
            ),
          }
        : {
            key: "total",
            label: t("pur.total"),
            sortable: true,
            render: (o) => (
              <TotalCell
                order={o}
                editable={canEditMoney(can, o)}
                onSaved={reload}
                onPayments={can("purchases.payments.view") ? () => openPanel(o.id, "payments") : undefined}
              />
            ),
          },
      {
        key: "status",
        label: t("col.status"),
        render: (o) => (
          <span className="flex flex-col items-start gap-1">
            <StatusTag status={o.status} />
            {o.deleted && <Pill tone="danger">{t("pur.deleted")}</Pill>}
            <StatusNote order={o} />
          </span>
        ),
      },
      {
        key: "createdAt",
        label: t("pur.created"),
        sortable: true,
        render: (o) => (
          <span className="flex flex-col items-start gap-0.5 whitespace-nowrap">
            <span className="text-xs">{shortDate(o.createdAt)}</span>
            <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]" title={t("pur.updated")}>
              <Icon name="penPaper" size={11} />
              {shortDate(o.updatedAt)}
            </span>
          </span>
        ),
      },
    ],
    [t, can, openPanel, reload, wallet],
  );

  const filters = useOrderFilters({ status, oneSupplier: Boolean(supplierId) });

  const bulkActions: Array<BulkAction<PurchaseOrderRow>> = [
    { key: "status", label: t("pur.changeStatus"), icon: <Icon name="refresh" size={14} />, permission: "purchases.orders.edit", onSelect: (rows) => setAsk({ kind: "status", rows }) },
    { key: "receive_all", label: t("pur.receive"), icon: <Icon name="delivery" size={14} />, permission: "purchases.orders.receive", onSelect: (rows) => void bulk(rows, "receive_all") },
    { key: "finish", label: t("pur.finish"), icon: <Icon name="check" size={14} />, permission: "purchases.orders.finish", onSelect: (rows) => setStockIds(rows.map((r) => r.id)) },
    { key: "credit", label: t("pur.setCredit"), icon: <Icon name="wallet" size={14} />, permission: "purchases.payments.manage", onSelect: (rows) => void bulk(rows, "credit") },
    { key: "pay_rest", label: t("pur.payRest"), icon: <Icon name="coins" size={14} />, permission: "purchases.payments.manage", onSelect: (rows) => void bulk(rows, "pay_rest") },
    { key: "reset", label: t("pur.reset"), icon: <Icon name="refresh" size={14} />, tone: "danger", permission: "purchases.orders.reset", onSelect: (rows) => setAsk({ kind: "reset", rows }) },
    { key: "delete", label: t("act.delete"), icon: <TrashIcon />, tone: "danger", permission: "purchases.orders.delete", onSelect: (rows) => void remove(rows) },
  ];

  const menu = (key: OrderPanel, label: string, icon: React.ReactNode, tone: "primary" | "success" | "warning" | "info" | "danger", permission?: string, hidden?: (o: PurchaseOrderRow) => boolean) => ({
    key,
    label,
    icon,
    tone,
    menu: true,
    permission,
    hidden: (o: PurchaseOrderRow) => o.deleted || (hidden?.(o) ?? false),
    onSelect: (o: PurchaseOrderRow) => openPanel(o.id, key),
  });

  const create = (): void => router.push("/order-purchases/orders/create");
  // The page's rows added up per currency, under the Total column. Only the ones that count.
  const totals = (rows: PurchaseOrderRow[]): Partial<Record<string, React.ReactNode>> => {
    const sums = new Map<string, { owed: number; paid: number; credit: number; buy: number; sell: number; margin: number }>();
    const cents = (v: string | null): number => Math.round(Number(v ?? 0) * 100);
    rows.filter((r) => r.counted).forEach((r) => {
      const c = sums.get(r.currencyCode) ?? { owed: 0, paid: 0, credit: 0, buy: 0, sell: 0, margin: 0 };
      c.owed += cents(r.owed);
      c.paid += cents(r.paid);
      c.credit += cents(r.remaining);
      c.buy += cents(r.buyingTotal);
      c.sell += cents(r.sellingTotal);
      c.margin += cents(r.margin);
      sums.set(r.currencyCode, c);
    });
    const pill = (tone: "warning" | "info" | "success" | "danger", value: number, code: string) =>
      value !== 0 && (
        <Pill tone={tone}>
          {money(String(value / 100), code)}
        </Pill>
      );
    return {
      id: <span className="whitespace-nowrap text-sm">{t("orders.foot.total")} ({rows.length})</span>,
      [wallet ? "owed" : "total"]: (
        <span className="flex flex-col items-start gap-1">
          {[...sums].map(([code, c]) =>
            wallet ? (
              <span key={code} className="flex gap-1 whitespace-nowrap">
                <Pill tone="info" title={t("pur.totalPayments")}>{money(String(c.owed / 100), code)}</Pill>
                <Pill tone="success" title={t("pur.paid")}>{money(String(c.paid / 100), code)}</Pill>
                <Pill tone="warning" title={t("pur.credit")}>{money(String(c.credit / 100), code)}</Pill>
              </span>
            ) : (
              <span key={code} className="flex gap-1 whitespace-nowrap">
                {pill("warning", c.buy, code)}
                {pill("info", c.sell, code)}
                {pill(c.margin < 0 ? "danger" : "success", c.margin, code)}
              </span>
            ),
          )}
        </span>
      ),
    };
  };
  return (
    <div className="space-y-4">
      {!wallet && <PurchaseStatusStrip query={filtered} view={status} refreshKey={refreshKey} />}
      {/* The card clips what leaves it, and on a short list that is half of the bulk menu. */}
      <div className="[&_.overflow-hidden:has(input[type=checkbox]:checked)]:overflow-visible">
        <DataTable<PurchaseOrderRow>
          title={title}
          hideHeader={wallet}
          toolbarStart={toolbarStart}
          // Ticked rows are exported alone; with none ticked, everything the filters match.
          toolbarEnd={wallet ? toolbarEnd : (ids) => <ExportMenu excelOnly disabled={!query} start={(f) => startPurchaseExport("exportPurchaseOrders", ids.length ? idsQuery(ids) : query!, f)} />}
          selectable={can("purchases.export")}
          footer={totals}
          // The three wallet sums run on over the empty cells beside them.
          footerSpan={wallet ? { owed: 3 } : undefined}
          columns={columns}
          filters={filters}
          load={load}
          refreshKey={refreshKey}
          rowKey={(o) => o.id}
          headerActions={wallet ? [] : [{ key: "create", label: t("pur.newOrder"), onSelect: create, variant: "primary", icon: <span aria-hidden="true" className="text-lg leading-none">+</span>, permission: "purchases.orders.create" }]}
          bulkActions={bulkActions}
          rowActions={[
            { key: "delete", label: t("act.delete"), icon: <TrashIcon />, tone: "danger", beforeMenu: true, permission: "purchases.orders.delete", onSelect: (o) => void remove([o]) },
            { key: "edit", label: t("act.edit"), icon: <EditIcon />, tone: "primary", menu: true, permission: "purchases.orders.edit", hidden: (o) => o.deleted, onSelect: (o) => router.push(`/order-purchases/orders/${o.id}`) },
            menu("products", t("pur.manageProducts"), <Icon name="products" size={14} />, "success"),
            menu("status", t("pur.changeStatus"), <Icon name="refresh" size={14} />, "warning"),
            menu("payments", t("pur.payments"), <Icon name="coins" size={14} />, "info", "purchases.payments.view"),
            menu("receive", t("pur.receive"), <Icon name="delivery" size={14} />, "success", undefined, (o) => !["processing", "finished"].includes(o.status)),
            menu("stock", t("pur.addToStock"), <Icon name="warehouses" size={14} />, "primary", "purchases.orders.finish", (o) => o.unhandledQty === 0),
            menu("reset", t("pur.reset"), <Icon name="refresh" size={14} />, "danger", "purchases.orders.reset"),
            { key: "view", label: t("act.view"), icon: <EyeIcon />, tone: "success", afterMenu: true, onSelect: (o) => openPanel(o.id, "view") },
          ]}
        />
      </div>
      {panels.element}
      <StockDialog open={stockIds.length > 0} orderIds={stockIds} onClose={() => setStockIds([])} onDone={reload} />
      {warning}
      <BulkDialog
        onPayments={(o) => {
          setAsk(null);
          openPanel(o.id, "payments");
        }}
        onFinish={(rows) => {
          setAsk(null);
          setStockIds(rows.map((r) => r.id));
        }} key={ask ? `${ask.kind}${ask.rows.length}` : "none"} ask={ask} busy={busy} onClose={() => setAsk(null)} onRun={(action, extra) => ask && void bulk(ask.rows, action, extra)} />
      <Modal open={result !== null} onClose={() => setResult(null)} size="sm" title={t("pur.bulkSkipped", { n: result?.skipped.length ?? 0 })}>
        <ul className="flex max-h-[50vh] flex-col gap-2 cs-scroll-thin overflow-y-auto text-sm">
          {result?.skipped.map((s) => (
            <li key={s.id} className="flex items-start gap-2">
              <CopyRef value={s.ref} />
              <span className="text-[var(--text-body)]">{s.reason}</span>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}

function StatusNote({ order: o }: { order: PurchaseOrderRow }) {
  const { t } = useI18n();
  if (o.status === "finished") {
    return (
      <>
        <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold text-success">
          <svg width="13" height="10" viewBox="0 0 20 14" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
            <path d="m1 7 4 4L13 3M7 7l4 4 8-8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {shortDate(o.finishedAt)}
        </span>
        {o.unhandledQty > 0 && <Pill tone="warning">{t("pur.notInStockN", { n: o.unhandledQty })}</Pill>}
      </>
    );
  }
  if (o.status !== "processing" || o.receivedQty === 0) return null;
  const full = o.receivedQty >= o.orderedQty;
  return (
    <span className={`whitespace-nowrap rounded-full px-1.5 text-[10px] font-semibold leading-4 ${TONE_CLASS[full ? "success" : "warning"]}`} title={`${o.receivedQty} / ${o.orderedQty}`}>
      {t(full ? "pur.fully" : "pur.partial")}
    </span>
  );
}

/**
 * Buying (warning) and selling (primary), then what is still owed (danger) and
 * the margin (success). A zero amount is not shown. Clicking opens the same
 * totals form as the order page.
 */
function TotalCell({ order, editable, onSaved, onPayments }: { order: PurchaseOrderRow; editable: boolean; onSaved: () => void; onPayments?: () => void }) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);
  const cur = order.currencyCode;
  // Cost fields are null for a viewer who may not see them, so they read as zero.
  const has = (v: string | null): boolean => Number(v ?? 0) !== 0;
  const line = "flex flex-wrap items-center gap-1 whitespace-nowrap tabular-nums";
  const widgets = (
    <span className="flex flex-col items-start gap-1">
      <span className={line}>
        {has(order.buyingTotal) && (
          <Pill tone="warning">{t("pur.buyShort")}: {money(order.buyingTotal, cur)}</Pill>
        )}
        {has(order.sellingTotal) && (
          <Pill tone="info">{t("pur.sellShort")}: {money(order.sellingTotal, cur)}</Pill>
        )}
      </span>
      <span className={line}>
        {has(order.remaining) && (
          <Pill tone="danger">{t("pur.pay.credit")}: {money(order.remaining, cur)}</Pill>
        )}
        {has(order.margin) && (
          // A loss is never green.
          <Pill tone={Number(order.margin) < 0 ? "danger" : "success"} >{t("pur.margin")}: {money(order.margin, cur)}</Pill>
        )}
      </span>
    </span>
  );
  if (!editable) return widgets;
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={`${t("act.edit")} ${order.ref}`} onClick={() => setOpen(true)} className="cursor-pointer text-start">
        {/* Nothing to show on an empty order, but it still has to open. */}
        {[order.buyingTotal, order.sellingTotal, order.remaining, order.margin].some(has) ? widgets : "—"}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={t("pur.financials")} size="sm">
        {open && (
          <TotalsForm
            order={order}
            onPayments={
              order.buyingTotal !== null && onPayments
                ? () => {
                    setOpen(false);
                    onPayments();
                  }
                : undefined
            }
            onSaved={() => {
              setOpen(false);
              onSaved();
            }}
          />
        )}
      </Modal>
    </>
  );
}

function BulkDialog({
  ask,
  busy,
  onClose,
  onRun,
  onFinish,
  onPayments,
}: {
  ask: { kind: BulkAsk; rows: PurchaseOrderRow[] } | null;
  busy: boolean;
  onClose: () => void;
  onFinish: (rows: PurchaseOrderRow[]) => void;
  onPayments: (order: PurchaseOrderRow) => void;
  onRun: (action: PurchaseBulkAction, extra?: { status?: PurchaseStatus; resetType?: PurchaseResetType }) => void;
}) {
  const { t } = useI18n();
  const can = useCan();
  const [cancelling, setCancelling] = React.useState(false);

  // The order page's own steps: cancel asks first, finishing goes through the
  // stock pop-up, and one order without a payment is sent to set it first.
  const move = (to: PurchaseStatus, rows: PurchaseOrderRow[]): void => {
    if (to === "cancelled") return setCancelling(true);
    if (to === "finished") return onFinish(rows);
    const [one] = rows;
    if (to === "processing" && rows.length === 1 && one.status === "payment_approval" && one.paymentState === "unset" && can("purchases.payments.view")) {
      notify.error(t("pur.payFirst"));
      return onPayments(one);
    }
    onRun("status", { status: to });
  };

  const titles: Record<BulkAsk, string> = {
    status: t("pur.changeStatus"),
    reset: t("pur.reset"),
  };
  return (
    <Modal open={ask !== null} onClose={onClose} busy={busy} size="sm" title={cancelling ? t("pur.cancelOrder") : ask ? titles[ask.kind] : ""} description={ask ? t("pur.ordersN", { n: ask.rows.length }) : undefined}>
      {cancelling && (
        <div className="flex flex-col gap-4">
          <p className="text-sm">{t("pur.cancelAskN")}</p>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setCancelling(false)}>
              {t("pur.back")}
            </Button>
            <Button size="sm" variant="danger" loading={busy} onClick={() => onRun("status", { status: "cancelled" })}>
              {t("pur.cancelOrder")}
            </Button>
          </div>
        </div>
      )}
      {ask?.kind === "status" && !cancelling && (
        <div className="flex flex-col gap-2">
          {/* Every status: an order that can't move there is skipped, with the reason. */}
          {STATUSES.filter((s) => can(s === "processing" ? "purchases.orders.approve" : s === "finished" ? "purchases.orders.finish" : "purchases.orders.edit")).map((s) => (
            <Button
              key={s}
              variant={MOVE_VARIANT[s]}
              fullWidth
              onClick={() => move(s, ask.rows)}
            >
              {t(`pur.status.${s}`)}
            </Button>
          ))}
        </div>
      )}
      {ask?.kind === "reset" && <ResetPicker busy={busy} onConfirm={(resetType) => onRun("reset", { resetType })} />}
    </Modal>
  );
}
