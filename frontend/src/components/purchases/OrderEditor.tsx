"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  type PurchaseTransport,
  fetchPurchaseOrder,
  setPurchaseComplaint,
  setPurchaseTotals,
  startOrderExport,
  updatePurchaseOrder,
  type PurchaseLog,
  type PurchaseOrderDetail,
  type PurchaseOrderRow,
  type PurchaseStatus,
} from "@/lib/api/purchases";
import { Icon } from "@/components/shell/icons";
import { EditIcon, Pill } from "@/components/table/cells";
import { TONES, type Tone } from "@/components/analytics/StatCard";
import { Button } from "@/components/ui/Button";
import { Pagination } from "@/components/table/Pagination";
import { Modal } from "@/components/ui/Modal";
import { useImpact } from "./ImpactDialog";
import { OrderPanels, ProductsPanel, ReceivePanel, StatusMoves, type OrderPanel } from "./OrderPanels";
import { OrderInfoForm, infoOf, toInput, type OrderInfo } from "./OrderInfoForm";
import {
  Block,
  MoneyInput,
  shortDate,
  CopyRef,
  EmptyNote,
  ExportMenu,
  LoadingRows,
  PayTag,
  StatusTag,
  canEditMoney,
  dayOf,
  isLocked,
  today,
  money,
  shortTime,
  useCan,
  useCountryName,
  usePurchaseOptions,
  useRun,
  ltr,
} from "./ui";

/** The order page: the same blocks, in the same order, as the sourcing dashboard. */
export function OrderEditor({ id }: { id: string }) {
  const { t } = useI18n();
  const can = useCan();
  const [detail, setDetail] = React.useState<PurchaseOrderDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [panel, setPanel] = React.useState<OrderPanel | null>(null);

  React.useEffect(() => {
    let alive = true;
    fetchPurchaseOrder(id)
      .then((d) => alive && setDetail(d))
      .catch((e: unknown) => alive && setError(friendlyMessage(e).message));
    return () => {
      alive = false;
    };
  }, [id]);

  if (error) return <EmptyNote>{error}</EmptyNote>;
  if (!detail) return <LoadingRows rows={7} />;

  const { order } = detail;
  const props = { detail, go: setPanel, apply: setDetail };
  return (
    <div className="flex flex-col gap-4">
      <Header detail={detail} go={setPanel} onSaved={setDetail} />
      <Block title={t("col.status")}>
        <StatusTrack order={order} cancelledFrom={detail.logs.some((l) => l.action === "status" && JSON.parse(l.data ?? "{}").from === "payment_approval" && JSON.parse(l.data ?? "{}").to === "cancelled") ? "payment_approval" : "pending"} />
        <div className="mt-5">
          <StatusMoves {...props} />
        </div>
      </Block>
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7">
          <InfoBlock key={`${order.supplierId}|${order.currencyCode}|${order.paid}`} detail={detail} onSaved={setDetail} />
        </div>
        <ReceivePanel {...props} title={t("pur.goods")} />
      </div>
      <div className="grid gap-4 lg:grid-cols-12">
        <ProductsPanel {...props} title={`${t("pur.products")} (${order.productsCount})`} />
        <div id="order-history" className="min-w-0 scroll-mt-20 lg:col-span-5">
          <Block title={t("pur.history")} className="flex h-full flex-col [&>div]:flex [&>div]:flex-1 [&>div]:flex-col">
            <History logs={detail.logs} />
          </Block>
        </div>
      </div>
      {can("purchases.orders.view") && <StockMoves detail={detail} />}
      <OrderPanels orderId={panel ? id : null} panel={panel} detail={detail} go={setPanel} onClose={() => setPanel(null)} onDetail={setDetail} />
    </div>
  );
}

function Header({ detail, go, onSaved }: { detail: PurchaseOrderDetail; go: (p: OrderPanel) => void; onSaved: (d: PurchaseOrderDetail) => void }) {
  const { t } = useI18n();
  const can = useCan();
  const { order, supplier } = detail;
  const [moves, setMoves] = React.useState(false);
  // Only the lines that moved the order from one status to another.
  const statusLogs = detail.logs.filter((l) => ["created", "status", "finished"].includes(l.action) || (l.action === "reset" && movedStatus(l)));
  const chip = "inline-flex cursor-pointer rounded-full transition hover:ring-2 hover:ring-[var(--ring)]/50 hover:brightness-125";
  const who = [
    `${t("pur.creation")}: ${shortTime(order.createdAt)}`,
    order.createdBy && `${t("pur.byShort")}: ${order.createdBy}`,
  ].filter(Boolean);
  const skus = detail.items.map((i) => `${i.skuCode} x${i.qty}`).join(" * ");
  return (
    <header className="grid items-center gap-4 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4 md:grid-cols-[minmax(0,360px)_auto] md:justify-between xl:grid-cols-[fit-content(360px)_minmax(0,1fr)_auto]">
      <div className="flex min-w-0 max-w-[360px] flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="flex">
            <CopyRef value={order.ref} />
          </h1>
          <button type="button" aria-haspopup="dialog" title={t("pur.history")} onClick={() => setMoves(true)} className={chip}>
            <StatusTag status={order.status} />
          </button>
          {order.deleted && <Pill tone="danger">{t("pur.deleted")}</Pill>}
          {order.status === "processing" && order.receivedQty > 0 && (
            <Pill tone={order.receivedQty >= order.orderedQty ? "success" : "warning"} title={`${order.receivedQty} / ${order.orderedQty}`}>
              {t(order.receivedQty >= order.orderedQty ? "pur.fully" : "pur.partial")}
            </Pill>
          )}
          <button type="button" aria-haspopup="dialog" title={t("pur.payment")} onClick={() => go("payments")} className={chip}>
            <PayTag order={order} plain>
              <Icon name="arrowUpRight" size={11} strokeWidth={2.4} className="rtl:-scale-x-100" />
            </PayTag>
          </button>
        </div>
        <p className="text-xs text-[var(--text-muted)]">{who.join(" · ")}</p>
        <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-[var(--text-muted)]">
          {supplier && <span>{`${t("pur.supplier")}: ${supplier.name}`}</span>}
          {supplier && order.deadline && <span aria-hidden="true">·</span>}
          <DeadlineLine order={order} />
        </p>
        {skus && (
          <button
            type="button"
            dir="ltr"
            title={skus}
            aria-haspopup="dialog"
            onClick={() => go("list")}
            className="block w-full min-w-0 truncate text-left text-xs font-semibold tabular-nums text-neutral-900 hover:underline rtl:text-right dark:text-white"
          >
            {detail.items.map((i, n) => (
              <React.Fragment key={i.id}>
                {n > 0 && " * "}
                {i.skuCode} <span className={TONES.amber.text}>x{i.qty}</span>
              </React.Fragment>
            ))}
          </button>
        )}
      </div>
      <TotalCards order={order} go={go} onSaved={onSaved} />
      <div className="grid w-full max-w-[315px] grid-cols-2 content-center gap-2 md:w-[315px] md:justify-self-end [&_button]:w-full [&_button]:justify-center">
        <ExportMenu variant="primary" label={t("pur.dl")} start={(f) => startOrderExport(order.id, f)} />
        {can("purchases.export") && detail.items.length > 0 && (
          <Button size="sm" variant="success" onClick={() => go("manifest")}>
            {t("pur.manifest")}
          </Button>
        )}
        {can("purchases.orders.reset") && !order.deleted && (
          <Button size="sm" variant="danger" onClick={() => go("reset")}>
            <Icon name="refresh" size={14} />
            {t("pur.reset")}
          </Button>
        )}
        <Button size="sm" variant="warning" onClick={() => document.getElementById("order-history")?.scrollIntoView({ behavior: "smooth" })}>
          {t("pur.history")}
        </Button>
      </div>
      <Modal open={moves} onClose={() => setMoves(false)} title={t("col.status")} size="md">
        {moves && (
          <ol className="flex flex-col">
            {statusLogs.map((l) => (
              <LogRow key={l.id} log={l} />
            ))}
          </ol>
        )}
      </Modal>
    </header>
  );
}

/** Red once late, amber in the last 30% of the time between creation and deadline. */
function DeadlineLine({ order }: { order: PurchaseOrderRow }) {
  const { t } = useI18n();
  if (!order.deadline) return null;
  const day = (s: string): number => Date.parse(`${s.slice(0, 10)}T00:00:00Z`);
  const end = day(order.deadline);
  const left = end - day(today());
  const all = end - day(dayOf(order.createdAt));
  const open = !["finished", "cancelled"].includes(order.status);
  const tone = !open ? null : left < 0 ? "danger" : left <= all * 0.3 ? "amber" : null;
  return (
    <span className={cn("inline-flex items-center gap-1 font-semibold", tone ? TONES[tone].text : "text-[var(--text-body)]")}>
      <Icon name={tone ? "alertTriangle" : "calendar"} size={13} className="shrink-0" />
      {t("pur.deadline")}: {shortDate(order.deadline)}
    </span>
  );
}

/** A reset that only cleared payments or goods left the status where it was. */
function movedStatus(log: PurchaseLog): boolean {
  try {
    const d = JSON.parse(log.data ?? "{}") as { from?: string; to?: string };
    return d.from !== d.to;
  } catch {
    return false;
  }
}

const TRACK: PurchaseStatus[] = ["pending", "payment_approval", "processing", "finished"];

function StatusTrack({ order, cancelledFrom }: { order: PurchaseOrderRow; cancelledFrom: PurchaseStatus }) {
  const { t } = useI18n();
  const dead = order.status === "cancelled";
  // A cancelled order shows where it stopped.
  const at = dead ? TRACK.indexOf(cancelledFrom) : TRACK.indexOf(order.status);
  const current = dead ? t(`pur.status.${order.status}`) : t(`pur.status.${TRACK[at]}`);
  const when = `${shortTime(order.statusAt)}${order.statusBy ? ` ${t("pur.by", { name: order.statusBy })}` : ""}`;
  const prev = at > 0 ? TRACK[at - 1] : undefined;
  const next = dead ? undefined : TRACK[at + 1];
  const tile = "flex min-w-0 flex-1 items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-2 text-xs font-semibold";
  return (
    <>
      {/* Small phones: the current step alone, with the one before and the one after. */}
      <div className="flex flex-col gap-2 min-[600px]:hidden">
        <div aria-current="step">
          <span className={cn("block h-1.5 rounded-full", dead ? "bg-danger" : order.status === "finished" ? "bg-success" : "bg-primary-500")} />
          <p className="mt-2 text-sm font-semibold">{current}</p>
          <p className="text-[11px] text-[var(--text-muted)]">{when}</p>
        </div>
        {(prev || next) && (
          <div className="flex gap-2">
            {prev && (
              <div className={tile}>
                <Icon name="check" size={13} strokeWidth={3} className="shrink-0 text-success" />
                <span className="min-w-0">{t(`pur.status.${prev}`)}</span>
              </div>
            )}
            {next && (
              <div className={cn(tile, "text-[var(--text-muted)]")}>
                <Icon name="chevronEnd" size={13} strokeWidth={3} className="shrink-0 rtl:rotate-180" />
                <span className="min-w-0">
                  {t("pur.nextStatus")}: {t(`pur.status.${next}`)}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
      <ol className="hidden grid-cols-4 gap-1.5 min-[600px]:grid sm:gap-2">
        {TRACK.map((s, i) => {
          const done = i < at || order.status === "finished";
          const now = i === at && !done;
          return (
            <li key={s} aria-current={i === at ? "step" : undefined} className="min-w-0">
              <span
                className={cn(
                  "block h-1.5 rounded-full transition-colors",
                  now && dead ? "bg-danger" : done ? "bg-success" : now ? "bg-primary-500" : "bg-[var(--surface-muted)]",
                )}
              />
              <span className={cn("mt-2 flex items-start gap-1 text-xs sm:items-center sm:gap-1.5 font-semibold sm:text-sm", !done && !now && "text-[var(--text-muted)]")}>
                {done && <Icon name="check" size={13} strokeWidth={3} className="shrink-0 text-success" />}
                <span className="sm:truncate">{now && dead ? current : t(`pur.status.${s}`)}</span>
              </span>
              {i === at && (
                <span className="mt-0.5 block sm:truncate text-[11px] text-[var(--text-muted)]" title={order.statusBy ?? undefined}>
                  {when}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}

/* The e-global order page's vehicles (16x16, filled): plane, boat, truck. */
const VEHICLES: Record<PurchaseTransport, string> = {
  air: "M6.428 1.151C6.708.591 7.213 0 8 0s1.292.592 1.572 1.151C9.861 1.73 10 2.431 10 3v3.691l5.17 2.585a1.5 1.5 0 0 1 .83 1.342V12a.5.5 0 0 1-.582.493l-5.507-.918-.375 2.253 1.318 1.318A.5.5 0 0 1 10.5 16h-5a.5.5 0 0 1-.354-.854l1.318-1.318-.375-2.253-5.507.918A.5.5 0 0 1 0 12v-1.382a1.5 1.5 0 0 1 .83-1.342L6 6.691V3c0-.568.14-1.271.428-1.849Z",
  sea: "M8 0a.5.5 0 0 1 .5.5V2h2a.5.5 0 0 1 .48.36l1 3.5H15a.5.5 0 0 1 .48.64l-1.4 4.9A2.5 2.5 0 0 1 11.68 13H4.32a2.5 2.5 0 0 1-2.4-1.6L.52 6.5A.5.5 0 0 1 1 5.86h3.02l1-3.5A.5.5 0 0 1 5.5 2h2V.5A.5.5 0 0 1 8 0ZM5.9 3l-.83 2.86h5.86L10.1 3H5.9Z",
  land: "M0 3.5A1.5 1.5 0 0 1 1.5 2h9A1.5 1.5 0 0 1 12 3.5V5h1.02a1.5 1.5 0 0 1 1.17.563l1.481 1.85a1.5 1.5 0 0 1 .329.938V10.5a1.5 1.5 0 0 1-1.5 1.5H14a2 2 0 1 1-4 0H5a2 2 0 1 1-3.998-.085A1.5 1.5 0 0 1 0 10.5v-7zM12 10a2 2 0 0 1 1.732 1h.768a.5.5 0 0 0 .5-.5V8.35a.5.5 0 0 0-.11-.312l-1.48-1.85A.5.5 0 0 0 13.02 6H12v4zm-9 1a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm9 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2z",
};

/** Sourcing country to destination country. The vehicle travels only while processing. */
function Route({ from, to, transport, at }: { from: string; to: string; transport: PurchaseTransport; at: "start" | "moving" | "end" }) {
  return (
    <div className={cn("flex items-center gap-3 text-sm font-semibold", `cs-route-${at}`)}>
      <span className="min-w-0 break-words">{from}</span>
      <span aria-hidden="true" className="relative flex h-6 min-w-14 flex-1 items-center rtl:-scale-x-100">
        <span className="cs-route-line" />
        <span className="cs-route-vehicle bg-primary-500/15 text-primary-600 dark:text-primary-300">
          <svg viewBox="0 0 16 16" fill="currentColor" className={cn("h-[13px] w-[13px]", transport === "air" && "rotate-90")}>
            <path d={VEHICLES[transport]} />
          </svg>
        </span>
      </span>
      <span className="min-w-0 break-words text-end">{to}</span>
    </div>
  );
}

function InfoBlock({ detail, onSaved }: { detail: PurchaseOrderDetail; onSaved: (d: PurchaseOrderDetail) => void }) {
  const { t } = useI18n();
  const can = useCan();
  const { busy, run } = useRun();
  const nameOf = useCountryName();
  const { countries } = usePurchaseOptions();
  const { order, supplier } = detail;
  const saved = infoOf(order);
  const [draft, setDraft] = React.useState<OrderInfo | null>(null);
  const [complaint, setComplaint] = React.useState(false);
  const edit = can("purchases.orders.edit") && !order.deleted;
  const locked = !edit || order.status === "cancelled";
  const { ask, element: warning } = useImpact();

  /** A new currency or supplier moves money: say what happens first. */
  const confirmed = async (d: OrderInfo): Promise<boolean> => {
    const currency = d.currencyCode !== order.currencyCode;
    const supplierMoves = d.supplierId !== order.supplierId && isLocked(order);
    if ((!currency || order.productsCount === 0) && !supplierMoves) return true;
    const title = currency ? t("pur.toCurrency", { cur: d.currencyCode }) : t("pur.changeSupplier");
    const notes = [
      currency && Number(order.paid ?? 0) > 0 && t("pur.paidToo"),
      currency && Number(order.remaining ?? 0) > 0 && t("pur.creditToo"),
      currency && supplierMoves && t("pur.supplierMoves"),
      order.counted && t("pur.walletsToo"),
    ].filter((n): n is string => Boolean(n));
    const text = currency ? t("pur.toCurrencyText", { from: order.currencyCode, to: d.currencyCode }) : t("pur.supplierMoves");
    return (await ask({ title, update: { label: title, text }, notes })) !== null;
  };

  const save = (): void => {
    if (!draft) return;
    if (draft.codeDraft) {
      notify.error(t("pur.codeShort"));
      return;
    }
    void run(async () => {
      if (!(await confirmed(draft))) return;
      const next = await updatePurchaseOrder({ id: order.id, ...toInput(draft), ...(isLocked(order) ? { totals: "update" as const } : {}) });
      setDraft(null);
      onSaved(next);
      notify.success(t("pur.saved"));
    });
  };
  const country = (id: number | null): string => (id ? nameOf(countries.find((c) => c.id === id)) : "—");
  const facts: Array<[string, React.ReactNode]> = [
    [t("pur.supplier"), supplier?.name ?? "—"],
    [t("pur.transport"), order.transport ? t(`pur.transport.${order.transport}`) : "—"],
    [t("pur.note"), order.note || "—"],
    [t("pur.city"), order.fromCity || "—"],
    [t("pur.deadline"), shortDate(order.deadline)],
    [t("pur.codes"), order.codes.join(", ") || "—"],
  ];
  return (
    <Block
      className="h-full"
      title={t("pur.information")}
      actions={
        <>
          {(order.complaint || (order.status === "finished" && edit)) && (
            <Button size="sm" variant="danger" aria-haspopup="dialog" onClick={() => setComplaint(true)}>
              {t("pur.complaint")}
            </Button>
          )}
          {!locked && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setDraft(draft ? null : saved)}>
              {!draft && <EditIcon />}
              {draft ? t("common.cancel") : t("act.edit")}
            </Button>
          )}
        </>
      }
    >
      {draft ? (
        <div className="flex flex-col gap-5">
          <OrderInfoForm narrow value={draft} onChange={setDraft} moneyLocked={!canEditMoney(can, order)} paid={Number(order.paid ?? 0) > 0} supplierName={supplier?.name} />
          <Button className="self-center px-12" size="lg" loading={busy} onClick={save}>
            {t("common.save")}
          </Button>
        </div>
      ) : (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
          {facts.map(([label, value]) => (
            <div key={label} className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
              <dt className="text-xs text-[var(--text-muted)]">{label}</dt>
              <dd className="min-w-0 break-words font-semibold">{value}</dd>
            </div>
          ))}
          <div className="col-span-2 mt-2">
            <dt className="sr-only">{`${t("pur.fromCountry")} → ${t("pur.toCountry")}`}</dt>
            <dd>
              <Route
                from={country(order.fromCountryId)}
                to={country(order.toCountryId)}
                transport={order.transport ?? "air"}
                // Arrived (finished, or every unit received) parks at the end; only processing travels.
                at={order.status === "finished" || (order.orderedQty > 0 && order.receivedQty >= order.orderedQty) ? "end" : order.status === "processing" ? "moving" : "start"}
              />
            </dd>
          </div>
        </dl>
      )}
      <Modal open={complaint} onClose={() => setComplaint(false)} title={t("pur.complaint")} size="sm">
        {complaint && (
          <Complaint
            order={order}
            edit={edit}
            onSaved={(d) => {
              setComplaint(false);
              onSaved(d);
            }}
          />
        )}
      </Modal>
      {warning}
    </Block>
  );
}

/** Three per row: what the order is worth, then what was paid and what is still owed. */
function TotalCards({ order, go, onSaved }: { order: PurchaseOrderRow; go: (p: OrderPanel) => void; onSaved: (d: PurchaseOrderDetail) => void }) {
  const { t } = useI18n();
  const can = useCan();
  const [open, setOpen] = React.useState(false);
  const edit = canEditMoney(can, order);
  const cur = order.currencyCode;
  const costs = order.buyingTotal !== null;
  const payments = can("purchases.payments.view");
  const corner =
    "absolute -end-2 -top-2.5 grid h-6 w-6 place-items-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-primary-600 shadow-sm hover:border-primary-500/40 dark:text-primary-300";
  const card = (tone: Tone, label: string, value: string | null | undefined, beside?: React.ReactNode, action?: React.ReactNode): React.ReactElement => (
    <div className={cn("relative flex min-w-0 flex-col justify-center rounded-[var(--radius-md)] px-2.5 py-1.5", TONES[tone].tile)}>
      <dt className={cn("text-[11px] font-semibold", TONES[tone].text)}>{label}</dt>
      <dd className="flex flex-wrap items-baseline gap-x-1.5">
        <span className={cn("text-xs font-extrabold tabular-nums sm:text-sm", TONES[tone].text)}>{money(value, cur)}</span>
        {beside}
        {action}
      </dd>
    </div>
  );
  return (
    <div className="relative min-w-0 md:order-last md:col-span-2 xl:order-none xl:col-span-1">
      <dl className={cn("grid auto-rows-fr gap-2", !costs ? "grid-cols-1" : order.counted ? "grid-cols-3" : "grid-cols-2")}>
        {costs &&
          card(
            "brand",
            t("pur.buying"),
            order.buyingTotal,
            Number(order.taxTotal ?? 0) > 0 && (
              <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
                {t("pur.taxTotal")}: {money(order.taxTotal, cur)}
              </span>
            ),
          )}
        {card(
          "violet",
          t("pur.selling"),
          order.sellingTotal,
          undefined,
          edit && (
            <button type="button" aria-haspopup="dialog" title={t("act.edit")} aria-label={t("act.edit")} onClick={() => setOpen(true)} className={corner}>
              <EditIcon />
            </button>
          ),
        )}
        {/* Nothing is paid or owed before the payment is settled. */}
        {costs &&
          order.counted &&
          card(
            Number(order.remaining ?? 0) > 0 ? "amber" : "success",
            t("pur.paid"),
            order.paid ?? "0",
            undefined,
            payments && (
              <button type="button" aria-haspopup="dialog" title={t("pur.payments")} aria-label={t("pur.payments")} onClick={() => go("payments")} className={cn(corner, "flex w-auto gap-1 px-1.5")}>
                <EditIcon />
                <Icon name="wallet" size={14} />
              </button>
            ),
          )}
        {costs && card("sky", t("pur.delivery"), order.deliveryFees ?? "0")}
        {costs && card(Number(order.margin ?? 0) < 0 ? "danger" : "success", t("pur.margin"), order.margin)}
        {costs && order.counted && card(Number(order.remaining ?? 0) > 0 ? "amber" : "success", t("pur.pay.credit"), order.remaining ?? "0")}
      </dl>
      <Modal open={open} onClose={() => setOpen(false)} title={t("pur.financials")} size="sm">
        {open && (
          <TotalsForm
            order={order}
            onPayments={
              costs && payments
                ? () => {
                    setOpen(false);
                    go("payments");
                  }
                : undefined
            }
            onSaved={(d) => {
              setOpen(false);
              onSaved(d);
            }}
          />
        )}
      </Modal>
    </div>
  );
}

/** Only what was changed is sent. Emptying a total goes back to the automatic number. */
export function TotalsForm({ order, onSaved, onPayments }: { order: PurchaseOrderRow; onSaved: (d: PurchaseOrderDetail) => void; onPayments?: () => void }) {
  const { t } = useI18n();
  const { busy, run } = useRun();
  const { ask, element: warning } = useImpact();
  const costs = order.buyingTotal !== null;
  const start = {
    buying: String(Number(order.buyingTotal ?? 0)),
    selling: String(Number(order.sellingTotal)),
    deliveryFees: String(Number(order.deliveryFees ?? 0)),
    tax: String(Number(order.taxTotal ?? 0)),
  };
  const [values, setValues] = React.useState(start);
  const fields = [
    ...(costs ? [["buying", t("pur.buyingTotal"), order.buyingTyped] as const] : []),
    ["selling", t("pur.sellingTotal"), order.sellingTyped] as const,
    ...(costs ? [["deliveryFees", t("pur.fees"), false] as const, ["tax", t("pur.taxTotal"), order.taxTyped] as const] : []),
  ];
  const save = (): void => {
    const patch: { selling?: string | null; buying?: string | null; deliveryFees?: string | null; tax?: string | null } = {};
    for (const [key] of fields) {
      if (values[key] === start[key]) continue;
      patch[key] = values[key] === "" ? (key === "deliveryFees" ? "0" : null) : values[key];
    }
    if (Object.keys(patch).length === 0) {
      notify.error(t("pur.noChange"));
      return;
    }
    const locked = isLocked(order);
    void run(async () => {
      if (locked && !(await ask({ title: t("pur.financials"), question: t("pur.impactAsk", { status: t(`pur.status.${order.status}`) }), update: { label: t("pur.updateTotals"), text: t("pur.updateTotalsText") } }))) return;
      onSaved(await setPurchaseTotals({ orderId: order.id, ...patch, ...(locked ? { totals: "update" as const } : {}) }));
      notify.success(t("pur.saved"));
    });
  };
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="grid grid-cols-2 gap-3"
    >
      {fields.map(([key, label, typed]) => (
        <div key={key} className="min-w-0">
          <span className="mb-1 flex flex-wrap items-center justify-between gap-x-2 text-sm font-medium">
            {label}
            {typed && (
              <button type="button" onClick={() => setValues((v) => ({ ...v, [key]: "" }))} className="text-xs font-semibold text-primary-600 hover:underline dark:text-primary-300">
                {t("pur.automatic")}
              </button>
            )}
          </span>
          <MoneyInput className="w-full" label={label} value={values[key]} placeholder={t("pur.automatic")} onChange={(x) => setValues((v) => ({ ...v, [key]: x }))} currency={order.currencyCode} />
        </div>
      ))}
      <div className="col-span-2 flex gap-2">
        {onPayments && (
          <Button type="button" variant="warning" onClick={onPayments}>
            {t("pur.payments")}
          </Button>
        )}
        <Button type="submit" className="flex-1" loading={busy}>
          {t("common.save")}
        </Button>
      </div>
      {warning}
    </form>
  );
}

function Complaint({ order, edit, onSaved }: { order: PurchaseOrderRow; edit: boolean; onSaved: (d: PurchaseOrderDetail) => void }) {
  const { t } = useI18n();
  const { busy, run } = useRun();
  const [text, setText] = React.useState(order.complaint ?? "");
  return (
    <div className="flex flex-col gap-3">
      <textarea
        rows={4}
        maxLength={2000}
        value={text}
        disabled={!edit}
        aria-label={t("pur.complaint")}
        onChange={(e) => setText(e.target.value)}
        className="w-full resize-y rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm outline-none focus:border-primary-500 disabled:opacity-60"
      />
      {edit && (
        <Button
          fullWidth
          loading={busy}
          disabled={text.trim() === (order.complaint ?? "")}
          onClick={() =>
            void run(async () => {
              onSaved(await setPurchaseComplaint(order.id, text.trim() || null));
              notify.success(t("pur.saved"));
            })
          }
        >
          {t("common.save")}
        </Button>
      )}
    </div>
  );
}

function StockMoves({ detail }: { detail: PurchaseOrderDetail }) {
  const { t } = useI18n();
  if (detail.stockMoves.length === 0) return null;
  return (
    <Block title={t("pur.stockMoves")}>
      <ul className="flex max-h-64 flex-col divide-y divide-[var(--border)] cs-scroll-thin overflow-y-auto text-sm">
        {detail.stockMoves.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-2">
            <b>{m.skuCode}</b>
            <span className={cn("font-bold tabular-nums", m.kind === "add" ? "text-success" : "text-danger")}>
              {ltr(`${m.kind === "add" ? "+" : "-"}${Math.abs(m.qty)}`)}
            </span>
            <span dir="ltr" className="inline-flex items-center gap-1 text-xs tabular-nums text-[var(--text-muted)]">
              {m.stockBefore} <Icon name="chevronEnd" size={11} /> {m.stockAfter}
            </span>
            <span className="ms-auto text-xs text-[var(--text-muted)]">
              {shortTime(m.createdAt)}
              {m.by && ` ${t("pur.by", { name: m.by })}`}
            </span>
          </li>
        ))}
      </ul>
    </Block>
  );
}

// ── History ─────────────────────────────────────────────────────────────────

type Data = Record<string, unknown>;
const LOG_KEYS = [
  "created", "edited", "item_added", "item_edited", "item_removed", "totals_edited", "status", "credit", "paid",
  "payment_voided", "received", "finished", "stock_added", "reset", "complaint", "complaint_removed", "deleted",
] as const;
type LogKey = (typeof LOG_KEYS)[number];
const isLogKey = (v: string): v is LogKey => (LOG_KEYS as readonly string[]).includes(v);
const str = (v: unknown): string => (v === null || v === undefined || v === "" ? "—" : Array.isArray(v) ? v.join(", ") : String(v));

const LOGS_PER_PAGE = 10;

function History({ logs }: { logs: PurchaseLog[] }) {
  const { t } = useI18n();
  const [page, setPage] = React.useState(1);
  const box = React.useRef<HTMLOListElement>(null);
  if (logs.length === 0) return <EmptyNote>{t("pur.noData")}</EmptyNote>;
  const totalPages = Math.ceil(logs.length / LOGS_PER_PAGE);
  const at = Math.min(page, totalPages);
  const from = (at - 1) * LOGS_PER_PAGE;
  const shown = logs.slice(from, from + LOGS_PER_PAGE);
  const go = (p: number): void => {
    setPage(p);
    box.current?.scrollTo({ top: 0 });
  };
  return (
    <>
      <ol ref={box} className="cs-scroll-thin flex min-h-[300px] grow basis-0 flex-col overflow-y-auto pe-1">
        {shown.map((l) => (
          <LogRow key={l.id} log={l} />
        ))}
      </ol>
      {totalPages > 1 && (
        <Pagination
          mobile
          compact
          t={t}
          info={{ page: at, totalPages, total: logs.length, from: from + 1, to: from + shown.length, perPage: LOGS_PER_PAGE, clamped: false }}
          onPage={go}
          onPerPage={() => undefined}
        />
      )}
    </>
  );
}

function LogRow({ log }: { log: PurchaseLog }) {
  const { t } = useI18n();
  const data = React.useMemo<Data>(() => {
    try {
      return log.data ? (JSON.parse(log.data) as Data) : {};
    } catch {
      return {};
    }
  }, [log.data]);
  const statusText = (v: unknown): string => (typeof v === "string" && v in STATUS_KEYS ? t(STATUS_KEYS[v as PurchaseStatus]) : str(v));
  const values: Record<string, string> = {
    sku: str(data.sku),
    qty: Array.isArray(data.qty) ? str(data.qty.at(-1)) : str(data.qty),
    from: statusText(data.from),
    to: statusText(data.to),
    received: str(data.received),
    ordered: str(data.ordered),
    type: typeof data.type === "string" ? t(`pur.reset.${data.type as "full"}`) : "",
  };
  const text = isLogKey(log.action) ? t(`pur.log.${log.action}`, values) : log.action;
  return (
    <li className="flex gap-3 border-b border-[var(--border)] py-2.5 text-sm last:border-0">
      <span aria-hidden="true" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary-500" />
      <div className="min-w-0 flex-1">
        <p>
          <b>{log.by ?? "System"}</b> {text}
        </p>
        <Changes data={data} />
        {data.totals === "keep" && <p className="text-xs font-semibold text-warning">{t("pur.log.kept")}</p>}
        <time dateTime={log.createdAt} className="block text-xs text-[var(--text-muted)]">
          {shortTime(log.createdAt)}
        </time>
      </div>
    </li>
  );
}

const STATUS_KEYS = {
  pending: "pur.status.pending",
  payment_approval: "pur.status.payment_approval",
  processing: "pur.status.processing",
  finished: "pur.status.finished",
  cancelled: "pur.status.cancelled",
} as const;
const FIELD_KEYS = {
  supplier: "pur.supplier",
  currency: "pur.currency",
  fromCountryId: "pur.fromCountry",
  fromCity: "pur.city",
  toCountryId: "pur.toCountry",
  transport: "pur.transport",
  deadline: "pur.deadline",
  note: "pur.note",
  codes: "pur.codes",
  qty: "pur.qty",
  units: "pur.received",
  selling: "pur.selling",
  buying: "pur.buying",
  deliveryFees: "pur.fees",
  tax: "pur.tax",
  taxPercent: "pur.tax",
  amount: "pur.amount",
  reason: "pur.reasonShort",
  text: "pur.complaint",
} as const;

/** What moved: `Qty 10 -> 7`. Pairs that did not change are left out. */
function Changes({ data }: { data: Data }) {
  const { t } = useI18n();
  const nameOf = useCountryName();
  const { countries } = usePurchaseOptions();
  const say = (key: string, v: unknown): string => {
    if (v === null || v === undefined || v === "") return "—";
    if (key.endsWith("CountryId")) return nameOf(countries.find((c) => c.id === Number(v)));
    if (key === "transport") return t(`pur.transport.${v as "air"}`);
    return str(v).replace(/^(-?\d+)\.00$/, "$1");
  };
  const flat: Data = { ...data, ...(data.changes as Data), ...(data.cost as Data), ...(data.money as Data) };
  const parts = Object.entries(FIELD_KEYS).flatMap<{ k: string; label: (typeof FIELD_KEYS)[keyof typeof FIELD_KEYS] | "pur.taxTotal"; from: string | null; to: string }>(([k, field]) => {
    const v = flat[k];
    // A pair is the order's VAT amount; a single value is a line's percent.
    const label = k === "tax" && Array.isArray(v) ? "pur.taxTotal" : field;
    if (v === undefined || v === null) return [];
    if (Array.isArray(v) && v.length === 2) {
      return str(v[0]) === str(v[1]) ? [] : [{ k, label, from: say(k, v[0]), to: say(k, v[1]) }];
    }
    return [{ k, label, from: null, to: say(k, v) }];
  });
  const lines = Array.isArray(data.lines) ? (data.lines as Data[]) : Array.isArray(data.stock) ? (data.stock as Data[]) : [];
  if (parts.length === 0 && lines.length === 0) return null;
  return (
    <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[var(--text-muted)]">
      {parts.map((p) => (
        <span key={p.k}>
          {t(p.label)}: {p.from !== null && <s>{p.from}</s>} <span className="font-semibold text-[var(--text-body)]">{p.to}</span>
        </span>
      ))}
      {lines.map((l, i) => (
        <span key={i} className="tabular-nums">
          {str(l.sku)} <b className="text-[var(--text-body)]">x {str(l.added ?? l.qty)}</b>
        </span>
      ))}
    </p>
  );
}
