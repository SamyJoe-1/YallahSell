"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { CountryFlag } from "@/lib/flag";
import { toAbsolute } from "@/lib/api/media";
import {
  HIDDEN,
  PURCHASE_FILE_ACCEPT,
  addPurchasePayment,
  deletePurchaseItem,
  savePurchaseItem,
  fetchPurchaseOrder,
  receivePurchaseGoods,
  resetPurchaseOrder,
  setPurchaseCredit,
  setPurchaseStatus,
  startManifestExport,
  startOrderExport,
  uploadPurchaseFile,
  voidPurchasePayment,
  type PurchaseItem,
  type PurchaseOrderDetail,
  type PurchasePayment,
  type PurchaseResetType,
  type PurchaseStatus,
  type PurchaseTotalsChoice,
} from "@/lib/api/purchases";
import { friendlyMessage } from "@/lib/useResource";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { Icon } from "@/components/shell/icons";
import { EditIcon, Pill, TrashIcon, type Tone } from "@/components/table/cells";
import { MediaInput } from "@/components/form/MediaInput";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { ImageZoom } from "@/components/ui/ImageZoom";
import { Modal } from "@/components/ui/Modal";
import { useImpact } from "./ImpactDialog";
import { ItemDialog } from "./ItemDialog";
import { StockDialog } from "./StockDialog";
import { BANK } from "./SupplierForm";
import {
  Block,
  CountryTag,
  Cover,
  DeadlineTag,
  EmptyNote,
  ExportMenu,
  LoadingRows,
  MarginText,
  MoneyInput,
  PayTag,
  SquareButton,
  StatusTag,
  canEditMoney,
  dayMoment,
  dayOf,
  isLocked,
  leftToPay,
  money,
  runExport,
  shortDate,
  shortTime,
  today,
  useCan,
  usePurchaseOptions,
  useRun,
  Name,
  owesMoney,
} from "./ui";

/** Every pop-up of one order. The table and the edit page open the same ones. */
export type OrderPanel = "view" | "list" | "products" | "status" | "payments" | "pay" | "cancel" | "receive" | "stock" | "reset" | "manifest";

const PAYABLE: PurchaseStatus[] = ["payment_approval", "processing", "finished"];
const RECEIVABLE: PurchaseStatus[] = ["processing", "finished"];

interface PanelProps {
  detail: PurchaseOrderDetail;
  go: (p: OrderPanel) => void;
  apply: (d: PurchaseOrderDetail) => void;
}

export function OrderPanels({
  orderId,
  panel,
  detail,
  go,
  onClose,
  onDetail,
}: {
  orderId: string | null;
  panel: OrderPanel | null;
  /** Empty while the order is still loading. */
  detail: PurchaseOrderDetail | null;
  go: (p: OrderPanel) => void;
  onClose: () => void;
  onDetail: (d: PurchaseOrderDetail) => void;
}) {
  const { t } = useI18n();
  const can = useCan();
  const router = useAppRouter();
  const ready = detail && detail.order.id === orderId ? detail : null;
  const ref = ready?.order.ref ?? (orderId ? `YS-${orderId}` : "");
  const props = ready ? { detail: ready, go, apply: onDetail } : null;

  const title: Record<OrderPanel, string> = {
    view: ref,
    list: t("pur.products"),
    products: t("pur.manageProducts"),
    status: t("pur.changeStatus"),
    payments: t("pur.payments"),
    pay: t("pur.addPayment"),
    cancel: t("pur.cancelOrder"),
    receive: t("pur.receive"),
    stock: t("pur.finish"),
    reset: t("pur.reset"),
    manifest: t("pur.manifest"),
  };
  const shown = panel && panel !== "stock" ? panel : null;
  return (
    <>
      <Modal
        open={shown !== null}
        onClose={onClose}
        title={shown ? title[shown] : ""}
        compact={shown === "view"}
        description={shown === "view" ? undefined : ref}
        size={shown === "status" || shown === "reset" || shown === "list" || shown === "cancel" ? "sm" : shown === "pay" ? "md" : shown === "products" ? "xl" : "lg"}
        footer={
          shown === "view" && ready ? (
            <>
              <ExportMenu side="top" start={(f) => startOrderExport(ready.order.id, f)} />
              {can("purchases.orders.view") && (
                <Button size="sm" onClick={() => router.push(`/order-purchases/orders/${ready.order.id}`)}>
                  {t("pur.open")}
                </Button>
              )}
            </>
          ) : undefined
        }
      >
        {!props ? (
          <LoadingRows />
        ) : shown === "view" ? (
          <ViewPanel {...props} />
        ) : shown === "list" ? (
          <ListPanel {...props} />
        ) : shown === "products" ? (
          <ProductsPanel {...props} />
        ) : shown === "status" ? (
          <StatusPanel {...props} />
        ) : shown === "payments" ? (
          <PaymentsPanel {...props} onDone={onClose} />
        ) : shown === "cancel" ? (
          <CancelConfirm {...props} onClose={onClose} />
        ) : shown === "pay" ? (
          <PaymentForm
            detail={props.detail}
            onCancel={onClose}
            onSaved={(d) => {
              props.apply(d);
              onClose();
            }}
          />
        ) : shown === "receive" ? (
          <ReceivePanel {...props} onDone={onClose} />
        ) : shown === "reset" ? (
          <ResetPanel {...props} onClose={onClose} />
        ) : shown === "manifest" ? (
          <ManifestPanel {...props} />
        ) : null}
      </Modal>
      <StockDialog
        open={panel === "stock" && orderId !== null}
        orderIds={orderId ? [orderId] : []}
        onClose={onClose}
        onDone={() => {
          if (orderId) void fetchPurchaseOrder(orderId).then(onDetail).catch(() => undefined);
        }}
      />
    </>
  );
}

/** The table's side: which order, which pop-up, and its details loaded once. */
export function useOrderPanels(onChanged: () => void): {
  open: (id: string, panel: OrderPanel) => void;
  element: React.ReactElement;
} {
  const [state, setState] = React.useState<{ id: string | null; panel: OrderPanel | null }>({ id: null, panel: null });
  const [detail, setDetail] = React.useState<PurchaseOrderDetail | null>(null);
  const wanted = React.useRef<string | null>(null);

  const open = React.useCallback((id: string, panel: OrderPanel) => {
    wanted.current = id;
    setState({ id, panel });
    setDetail(null);
    if (panel === "stock") return;
    fetchPurchaseOrder(id)
      .then((d) => wanted.current === id && setDetail(d))
      .catch((e: unknown) => {
        notify.error(friendlyMessage(e).message);
        if (wanted.current === id) setState({ id: null, panel: null });
      });
  }, []);

  return {
    open,
    element: (
      <OrderPanels
        orderId={state.id}
        panel={state.panel}
        detail={detail}
        go={(panel) => setState((s) => ({ ...s, panel }))}
        onClose={() => setState((s) => ({ ...s, panel: null }))}
        onDetail={(d) => {
          setDetail(d);
          onChanged();
        }}
      />
    ),
  };
}

// ── Short view ──────────────────────────────────────────────────────────────

function OpenButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:underline dark:text-primary-300">
      {children}
      <Icon name="chevronEnd" size={12} className="rtl:rotate-180" />
    </button>
  );
}

const TH = "px-2 py-1.5 text-start text-[11px] font-semibold text-[var(--text-muted)]";
const TD = "px-2 py-1.5 align-middle";
const VIEW_CELL = "py-0.5 pe-2 text-start last:pe-0";
/** Too long for half a phone's width. */
const WIDE_BANK = ["accountName", "accountNumber", "iban"];

function ViewPanel({ detail, go }: PanelProps) {
  const { t } = useI18n();
  const can = useCan();
  const { order, items, payments, supplier } = detail;
  const { countries } = usePurchaseOptions();
  const by = (id: number | null) => countries.find((c) => c.id === id);
  const fact = (label: string, node: React.ReactNode, wide = false): React.ReactElement => (
    <div className={cn("flex min-w-0 items-center gap-1.5", wide && "col-span-2")}>
      <dt className="shrink-0 text-[11px] text-[var(--text-muted)]">{label}</dt>
      <dd className="min-w-0 break-words font-medium">{node}</dd>
    </div>
  );
  const live = payments.filter((p) => !p.voidedAt);
  return (
    <div className="flex flex-col gap-1.5">
      <Block dense title={t("pur.information")} actions={can("purchases.orders.edit") && !order.deleted && <EditLink id={order.id} />}>
        <dl className="grid grid-flow-dense grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-[13px] sm:grid-cols-3">
          {fact(t("pur.supplier"), supplier?.name ?? "—")}
          {fact(t("pur.phone"), <span dir="ltr">{supplier?.phone ?? "—"}</span>)}
          {BANK.map(([k]) => supplier?.bank[k] && <React.Fragment key={k}>{fact(t(`pur.${k}`), <span dir="auto" className="break-all">{supplier.bank[k]}</span>, WIDE_BANK.includes(k))}</React.Fragment>)}
          {fact(t("pur.created"), shortDate(order.createdAt))}
          {order.status !== "finished" && fact(t("pur.deadline"), order.deadline && !CLOSED.includes(order.status) ? <DeadlineTag order={order} /> : shortDate(order.deadline))}
          {fact(
            t("pur.route"),
            <span className="flex flex-wrap items-center gap-x-1.5">
              <CountryTag country={by(order.fromCountryId)} />
              <Icon name="chevronEnd" size={12} className="rtl:rotate-180" />
              <CountryTag country={by(order.toCountryId)} />
            </span>,
            true,
          )}
          {fact(t("pur.total"), money(order.sellingTotal, order.currencyCode))}
          {fact(t("pur.margin"), <MarginText value={order.margin} currency={order.currencyCode} />)}
        </dl>
      </Block>
      <Block dense title={t("pur.products")} actions={<OpenButton onClick={() => go("products")}>{t("pur.details")}</OpenButton>}>
        {items.length === 0 ? (
          <EmptyNote>{t("pur.noProducts")}</EmptyNote>
        ) : (
          <div className="max-h-56 overflow-auto">
            <table className="w-full whitespace-nowrap text-[13px]">
              <thead className="text-[11px] text-[var(--text-muted)]">
                <tr>
                  {[t("pur.stepSku"), t("pur.qty"), t("pur.buying"), t("pur.selling"), t("pur.margin")].map((h) => (
                    <th key={h} className={cn(VIEW_CELL, "font-semibold")}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.id} className="border-t border-[var(--border)]">
                    <td className={cn(VIEW_CELL, "w-full whitespace-normal break-words leading-tight")} title={i.productName}><SkuName item={i} /></td>
                    <td className={cn(VIEW_CELL, "tabular-nums")}>{i.qty}</td>
                    <td className={cn(VIEW_CELL, "tabular-nums")}>{money(i.buying, i.buyingCurrency)}</td>
                    <td className={cn(VIEW_CELL, "tabular-nums")}>{money(i.selling, i.sellingCurrency)}</td>
                    <td className={VIEW_CELL}><MarginText value={i.margin} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Block>
      <Block dense title={<span className="flex items-center gap-2">{t("col.status")} <StatusTag status={order.status} />{order.deleted && <Pill tone="danger">{t("pur.deleted")}</Pill>}</span>} actions={!order.deleted && <OpenButton onClick={() => go("status")}>{t("pur.changeStatus")}</OpenButton>}>
        <div className="flex flex-wrap items-center gap-x-2 text-[11px] sm:text-xs">
          <span className="text-[var(--text-muted)]">
            {shortTime(order.statusAt)}
            {order.statusBy && ` ${t("pur.by", { name: order.statusBy })}`}
          </span>
          {order.orderedQty > 0 && (
            <span className="ms-auto font-semibold tabular-nums">
              {t("pur.received")} {order.receivedQty} / {order.orderedQty}
            </span>
          )}
        </div>
      </Block>
      {can("purchases.payments.view") && (
        <Block dense title={<span className="flex flex-wrap items-center gap-x-2">{t("pur.payments")} <PayTag order={order} /></span>} actions={<OpenButton onClick={() => go("payments")}>{t("pur.details")}</OpenButton>}>
          {live.length === 0 ? (
            <EmptyNote>{t("pur.noPayments")}</EmptyNote>
          ) : (
            <table className="w-full text-[13px]">
              <tbody>
                {live.slice(0, 5).map((p) => (
                  <tr key={p.id} className="border-b border-[var(--border)] last:border-0">
                    <td className={VIEW_CELL}>{shortDate(p.paidAt)}</td>
                    <td className={VIEW_CELL}><Pill tone={p.kind === "paid" ? "success" : "warning"}>{t(`pur.${p.kind}`)}</Pill></td>
                    <td className={cn(VIEW_CELL, "text-end font-semibold tabular-nums")}>{money(p.amount, p.currencyCode)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Block>
      )}
    </div>
  );
}

function EditLink({ id }: { id: string }) {
  const { t } = useI18n();
  const router = useAppRouter();
  return <OpenButton onClick={() => router.push(`/order-purchases/orders/${id}`)}>{t("act.edit")}</OpenButton>;
}

// ── Products ────────────────────────────────────────────────────────────────

function ListPanel({ detail, go }: PanelProps) {
  const { t } = useI18n();
  const can = useCan();
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex max-h-[55vh] flex-col gap-1.5 cs-scroll-thin overflow-y-auto">
        {detail.items.map((i) => (
          <li key={i.id} className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border)] p-2">
            <Cover src={i.productImage} alt={i.productName} size={36} />
            <span className="min-w-0 flex-1 leading-tight">
              <Name className="text-sm font-medium">{i.productName}</Name>
              <span className="text-xs"><SkuName item={i} /></span>
            </span>
            <span className="text-sm font-semibold tabular-nums">x {i.qty}</span>
          </li>
        ))}
      </ul>
      {canEditMoney(can, detail.order) && (
        <Button size="sm" variant="outline" className="self-end" onClick={() => go("products")}>
          <EditIcon />
          {t("act.edit")}
        </Button>
      )}
    </div>
  );
}

/** The products of an order with their prices. Also the products block of the edit page. */
/** With a `title` it draws its own block, and "Add product" sits in that header. */
export function ProductsPanel({ detail, apply, title }: PanelProps & { title?: string }) {
  const { t } = useI18n();
  const can = useCan();
  const { busy, run } = useRun();
  const [dialog, setDialog] = React.useState<{ open: boolean; item: PurchaseItem | null }>({ open: false, item: null });
  const [sure, setSure] = React.useState<string | null>(null);
  const { order, items } = detail;
  const editable = canEditMoney(can, order) && can("purchases.costs.view");
  const { ask, element: warning } = useImpact();
  /** Locked orders ask what happens to the money. `null` = nothing to ask, `false` = cancelled. */
  const choose = async (what: string, item: PurchaseItem | null, unitsOut: number): Promise<PurchaseTotalsChoice | null | false> => {
    if (!isLocked(order)) return null;
    const choice = await ask({
      title: what,
      question: t("pur.impactAsk", { status: t(`pur.status.${order.status}`) }),
      update: { label: t("pur.updateTotals"), text: t("pur.updateTotalsText") },
      keep: { label: t("pur.justThis"), text: t("pur.justThisText") },
      notes: unitsOut > 0 ? [t(item?.addedQty ? "pur.unitsOut" : "pur.unitsGone", { n: unitsOut })] : undefined,
    });
    return choice ?? false;
  };

  const add = editable && (
    <Button
      size={title ? "sm" : "md"}
      variant="outline"
      fullWidth={!title}
      className="border-primary-500 text-primary-600 hover:bg-primary-500/10 dark:text-primary-300"
      onClick={() => setDialog({ open: true, item: null })}
    >
      <span aria-hidden="true" className="text-lg leading-none">+</span>
      {t("pur.addProduct")}
    </Button>
  );

  const body = (
    <div className="flex flex-col gap-3">
      {items.length === 0 ? (
        <EmptyNote>{t("pur.noProducts")}</EmptyNote>
      ) : (
        <ul className="flex flex-wrap justify-center gap-2 sm:justify-start">
          {items.map((i) => (
            <li key={i.id} className="flex min-w-0 max-w-[260px] grow basis-[200px] flex-col overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)]">
              <div className="relative grid aspect-[4/3] w-full place-items-center overflow-hidden bg-[var(--surface-muted)] text-[var(--text-muted)]">
                {i.productImage ? (
                  <ImageZoom src={toAbsolute(i.productImage)} alt={i.productName} wrapperClassName="absolute inset-0 h-full w-full" className="h-full w-full object-cover" />
                ) : (
                  <Icon name="products" size={22} />
                )}
                <span className="absolute start-2 top-2 rounded-full bg-[var(--surface)] shadow-sm">
                  <Pill>{t(`pur.kind.${i.skuKind}`)}</Pill>
                </span>
                {editable && (
                  <div className="absolute end-2 top-2 flex gap-1.5">
                  <SquareButton label={t("act.edit")} tone="primary" className="bg-[var(--surface)]" onClick={() => setDialog({ open: true, item: i })}>
                    <EditIcon />
                  </SquareButton>
                  <SquareButton
                    label={sure === i.id ? t("common.confirm") : t("act.delete")}
                    tone="danger"
                    disabled={busy}
                    className={sure === i.id ? "border-danger bg-danger text-white hover:bg-danger" : "bg-[var(--surface)]"}
                    onClick={() => {
                      if (!isLocked(order) && sure !== i.id) {
                        setSure(i.id);
                        window.setTimeout(() => setSure((s) => (s === i.id ? null : s)), 3000);
                        return;
                      }
                      void run(async () => {
                        const totals = await choose(t("pur.deleteItem", { sku: i.skuCode }), i, i.receivedQty);
                        if (totals === false) return;
                        apply(await deletePurchaseItem(i.id, totals));
                        notify.success(t("pur.saved"));
                      });
                    }}
                  >
                    {sure === i.id ? <Icon name="check" size={15} strokeWidth={2.5} /> : <TrashIcon />}
                  </SquareButton>
                  </div>
                )}
              </div>
              <div className="flex flex-1 flex-col gap-2 p-2.5">
                <div className="min-w-0">
                  <Name className="text-sm font-semibold">{i.productName}</Name>
                  <p className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
                    <CountryFlag code={i.skuCountry} size={13} />
                    {i.skuCode}
                    {i.skuVariant && <span>{i.skuVariant}</span>}
                    {i.skuOwner}
                  </p>
                </div>
                <dl className="mt-auto grid grid-cols-2 gap-x-2 gap-y-1 text-xs">
                  {(
                    [
                      [t("pur.buying"), money(i.buying, i.buyingCurrency), "warning"],
                      [t("pur.selling"), money(i.selling, i.sellingCurrency), "info"],
                      [t("pur.qty"), i.qty, "neutral"],
                      [t("pur.margin"), i.margin === null ? "—" : money(i.margin, order.currencyCode), Number(i.margin ?? 0) < 0 ? "danger" : "success"],
                    ] as Array<[string, React.ReactNode, Tone]>
                  ).map(([label, value, tone]) => (
                    <div key={label} className="flex min-w-0 flex-wrap items-baseline gap-x-1">
                      <dt className="text-[var(--text-muted)]">{label}:</dt>
                      <dd className="tabular-nums">
                        <Pill tone={tone}>{value}</Pill>
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </li>
          ))}
        </ul>
      )}
      {!title && add}
      {!editable && isLocked(order) && can("purchases.orders.edit") && !order.deleted && <p className="text-xs text-[var(--text-muted)]">{t("pur.locked")}</p>}
      {warning}
      <ItemDialog
        open={dialog.open}
        item={dialog.item}
        order={{ ...detail.order, lines: items }}
        onClose={() => setDialog({ open: false, item: null })}
        onSave={async (line) => {
          const before = dialog.item?.receivedQty ?? 0;
          const totals = await choose(t(line.id ? "pur.editProduct" : "pur.addProduct"), dialog.item, before - line.receivedQty);
          if (totals === false) return;
          const next = await savePurchaseItem({
            id: line.id,
            orderId: detail.order.id,
            skuId: line.skuId,
            qty: line.qty,
            buying: line.buying ?? "",
            buyingCurrency: line.buyingCurrency,
            selling: line.selling,
            sellingCurrency: line.sellingCurrency,
            taxPercent: line.taxPercent ?? "0",
            ...(line.receivedQty < before ? { receivedQty: line.receivedQty } : {}),
            ...(totals ? { totals } : {}),
          });
          notify.success(t("pur.saved"));
          apply(next);
          setDialog({ open: false, item: null });
        }}
      />
    </div>
  );

  if (!title) return body;
  return (
    <Block title={title} actions={add} className="min-w-0 lg:col-span-7">
      {body}
    </Block>
  );
}

/** SKU with whose stock it is: one code can be on an order once per owner. */
function SkuName({ item: i }: { item: PurchaseItem }) {
  const { t } = useI18n();
  return (
    <>
      <b className="font-semibold">{i.skuCode}</b>{" "}
      <span className="text-xs text-[var(--text-muted)]">{i.skuOwner ?? t(`pur.kind.${i.skuKind}`)}</span>
    </>
  );
}

// ── Status ──────────────────────────────────────────────────────────────────

/** Which key each move needs, the same as the server's rule. */
const CLOSED: PurchaseStatus[] = ["cancelled"];
const MOVE_KEY: Record<PurchaseStatus, string> = {
  pending: "purchases.orders.edit",
  payment_approval: "purchases.orders.edit",
  processing: "purchases.orders.approve",
  finished: "purchases.orders.finish",
  cancelled: "purchases.orders.edit",
};

/** One colour per status, here and in the bulk pop-up. */
export const MOVE_VARIANT = {
  pending: "secondary",
  payment_approval: "warning",
  processing: "primary",
  finished: "success",
  cancelled: "danger",
} as const;

export function StatusMoves({ detail, go, apply }: PanelProps) {
  const { t } = useI18n();
  const can = useCan();
  const { busy, run } = useRun();
  const { order } = detail;
  const moves = detail.nextStatuses.filter((s) => can(MOVE_KEY[s]));
  const pay = order.status === "payment_approval" && can("purchases.payments.manage") && owesMoney(order);
  const receive = order.status === "processing" && can("purchases.orders.receive");
  if (moves.length === 0 && !pay && !receive) return <p className="text-sm text-[var(--text-muted)]">{t("pur.noMoves")}</p>;

  const move = (to: PurchaseStatus): void => {
    if (to === "finished") return go("stock");
    if (to === "processing" && order.paymentState === "unset" && can("purchases.payments.view")) {
      notify.error(t("pur.payFirst"));
      return go("payments");
    }
    if (to === "cancelled") return go("cancel");
    void run(async () => {
      apply(await setPurchaseStatus(order.id, to));
      notify.success(t("pur.saved"));
    });
  };
  return (
    <div className="flex flex-wrap gap-2">
      {pay && (
        <Button size="sm" variant="warning" disabled={busy} onClick={() => go("payments")}>
          {t("pur.setPayment")}
        </Button>
      )}
      {receive && (
        <Button size="sm" variant="warning" disabled={busy} onClick={() => go("receive")}>
          {t("pur.receiving")}
        </Button>
      )}
      {moves.map((s) => (
        <Button key={s} size="sm" disabled={busy} variant={MOVE_VARIANT[s]} onClick={() => move(s)}>
          {s === "cancelled" ? t("common.cancel") : t(`pur.status.${s}`)}
        </Button>
      ))}
    </div>
  );
}

/** "Cancel" asks here first, on the page and in the status pop-up. */
function CancelConfirm({ detail, apply, onClose }: PanelProps & { onClose: () => void }) {
  const { t } = useI18n();
  const { busy, run } = useRun();
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">{t("pur.cancelAsk")}</p>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={onClose}>
          {t("pur.back")}
        </Button>
        <Button
          size="sm"
          variant="danger"
          loading={busy}
          onClick={() =>
            void run(async () => {
              apply(await setPurchaseStatus(detail.order.id, "cancelled"));
              notify.success(t("pur.saved"));
              onClose();
            })
          }
        >
          {t("pur.cancelOrder")}
        </Button>
      </div>
    </div>
  );
}

function StatusPanel(props: PanelProps) {
  const { t } = useI18n();
  const { order } = props.detail;
  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="mb-1.5 text-xs font-semibold text-[var(--text-muted)]">{t("pur.current")}</p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StatusTag status={order.status} />
          <span>
            {shortTime(order.statusAt)}
            {order.statusBy && ` ${t("pur.by", { name: order.statusBy })}`}
          </span>
        </div>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold text-[var(--text-muted)]">{t("pur.moveTo")}</p>
        <StatusMoves {...props} />
      </div>
    </div>
  );
}

// ── Payments ────────────────────────────────────────────────────────────────

/** Also the supplier payment block of the edit page. */
export function PaymentsPanel({ detail, go, apply, onDone }: PanelProps & { onDone?: () => void }) {
  const { t } = useI18n();
  const can = useCan();
  const { busy, run } = useRun();
  const { order, payments } = detail;
  const canPay = can("purchases.payments.manage") && !order.deleted && PAYABLE.includes(order.status) && owesMoney(order);

  if (!can("purchases.payments.view")) return <PayTag order={order} />;
  return (
    <div className="flex flex-col gap-4">
      <dl className={cn("grid gap-2", order.counted && "grid-cols-3")}>
        {(
          [
            ["pur.total", order.owed, "bg-[var(--surface-muted)]"],
            // Nothing is paid or owed before the payment is settled.
            ...(order.counted
              ? ([
                  ["pur.paid", order.paid, "bg-success/10 text-success"],
                  ["pur.credit", order.remaining, "bg-warning/10 text-warning"],
                ] as const)
              : []),
          ] as const
        ).map(([k, v, skin]) => (
          <div key={k} className={cn("rounded-[var(--radius-md)] px-3 py-2", skin)}>
            <dt className="text-[11px] font-semibold opacity-80">{t(k)}</dt>
            <dd className="text-sm font-bold tabular-nums sm:text-base">{money(v, order.currencyCode)}</dd>
          </div>
        ))}
      </dl>
      {payments.length === 0 ? (
        <EmptyNote>{t("pur.noPayments")}</EmptyNote>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {payments.map((p) => (
            <PaymentRow key={p.id} payment={p} onVoided={apply} />
          ))}
        </ul>
      )}
      {canPay && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" aria-haspopup="dialog" onClick={() => go("pay")}>
            {t("pur.addPayment")}
          </Button>
          {order.paymentState === "unset" && (
            <Button
              size="sm"
              variant="outline"
              loading={busy}
              onClick={() =>
                void run(async () => {
                  apply(await setPurchaseCredit(order.id));
                  notify.success(t("pur.saved"));
                  onDone?.();
                })
              }
            >
              {t("pur.setCredit")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function PaymentRow({ payment: p, onVoided }: { payment: PurchasePayment; onVoided: (d: PurchaseOrderDetail) => void }) {
  const { t } = useI18n();
  const can = useCan();
  const { busy, run } = useRun();
  const [asking, setAsking] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const off = p.voidedAt !== null;
  return (
    <li className="rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="whitespace-nowrap">{shortDate(p.paidAt)}</span>
        <Pill tone={off ? "neutral" : p.kind === "paid" ? "success" : "warning"}>{t(`pur.${p.kind}`)}</Pill>
        {off && <Pill tone="danger">{t("pur.voided")}</Pill>}
        <span className={cn("ms-auto font-bold tabular-nums", off && "text-[var(--text-muted)] line-through")}>{money(p.amount, p.currencyCode)}</span>
        {!off && can("purchases.payments.void") && (
          <button type="button" onClick={() => setAsking((a) => !a)} className="text-xs font-semibold text-danger hover:underline">
            {t("pur.void")}
          </button>
        )}
      </div>
      {(p.by || p.reference || p.note || p.files.length > 0 || p.voidReason) && (
        <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-muted)]">
          {p.by && <span>{p.by}</span>}
          {p.reference && <span dir="ltr">{p.reference}</span>}
          {p.note && <span>{p.note}</span>}
          {p.files.map((f) => (
            <a key={f.url} href={toAbsolute(f.url)} target="_blank" rel="noreferrer" className="font-medium text-primary-600 hover:underline dark:text-primary-300">
              {f.name}
            </a>
          ))}
          {p.voidReason && <span className="text-danger">{p.voidReason}</span>}
        </p>
      )}
      {asking && !off && (
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            autoFocus
            value={reason}
            maxLength={255}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t("pur.reason")}
            aria-label={t("pur.reason")}
            className="h-9 min-w-40 flex-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm outline-none focus:border-primary-500"
          />
          <Button
            size="sm"
            variant="danger"
            loading={busy}
            onClick={() =>
              void run(async () => {
                onVoided(await voidPurchasePayment(p.id, reason.trim() || null));
                setAsking(false);
                notify.success(t("pur.saved"));
              })
            }
          >
            {t("pur.void")}
          </Button>
        </div>
      )}
    </li>
  );
}

const keepDrop = (): void => undefined;
/** The oldest day a payment can have. */
const yearAgo = (): string => dayOf(new Date(Date.now() - 365 * 86_400_000));

function PaymentForm({ detail, onCancel, onSaved }: { detail: PurchaseOrderDetail; onCancel: () => void; onSaved: (d: PurchaseOrderDetail) => void }) {
  const { t } = useI18n();
  const { order } = detail;
  const { busy, run } = useRun();
  const [uploading, setUploading] = React.useState(false);
  const left = leftToPay(order);
  // Someone who may not see the amounts pays all that is left.
  const blind = left === HIDDEN;
  // One key per form: a retry after a lost answer can never pay twice.
  const [idemKey] = React.useState(() => crypto.randomUUID());
  const [amount, setAmount] = React.useState(blind ? HIDDEN : "");
  const [date, setDate] = React.useState(today());
  const [reference, setReference] = React.useState("");
  const [note, setNote] = React.useState("");
  const [files, setFiles] = React.useState<Array<{ url: string; name: string }>>([]);
  const sendFile = React.useCallback(async (file: File): Promise<string> => {
    setUploading(true);
    try {
      const url = await uploadPurchaseFile(file);
      setFiles((x) => [...x, { url, name: file.name.slice(0, 120) }]);
      return url;
    } finally {
      setUploading(false);
    }
  }, []);
  const over = Number(amount) > Number(left);

  const save = (): void => {
    if (!blind && (!(Number(amount) > 0) || over)) {
      notify.error(over ? t("pur.tooMuch", { amount: money(left, order.currencyCode) }) : t("pur.required"));
      return;
    }
    void run(async () => {
      const d = await addPurchasePayment({
        orderId: order.id,
        amount: blind ? null : amount,
        paidAt: dayMoment(date),
        reference: reference.trim() || null,
        note: note.trim() || null,
        files,
        idemKey,
      });
      notify.success(t("pur.paymentSaved"));
      onSaved(d);
    });
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="grid gap-3 sm:grid-cols-2"
    >
      <div>
        <span className="mb-1 flex items-center justify-between text-sm font-medium">
          {t("pur.amount")}
          {blind ? (
            <span className="text-xs font-semibold text-[var(--text-muted)]">{t("pur.payFull")}</span>
          ) : (
            <button type="button" onClick={() => setAmount(String(Number(left)))} className="text-xs font-semibold text-primary-600 hover:underline dark:text-primary-300">
              {t("pur.payFull")}
            </button>
          )}
        </span>
        <MoneyInput className="h-10" label={t("pur.amount")} value={amount} onChange={setAmount} currency={order.currencyCode} invalid={over} disabled={blind} />
        {!blind && <p className={cn("mt-1 text-xs", over ? "font-semibold text-danger" : "text-[var(--text-muted)]")}>
          {over ? t("pur.tooMuch", { amount: money(left, order.currencyCode) }) : t("pur.leftToPay", { amount: money(left, order.currencyCode) })}
        </p>}
      </div>
      <div>
        <span className="mb-1 block text-sm font-medium">{t("pur.date")}</span>
        <DatePicker aria-label={t("pur.date")} value={date} min={yearAgo()} max={today()} onChange={(d) => setDate(d ?? today())} />
      </div>
      <input
        value={reference}
        maxLength={100}
        onChange={(e) => setReference(e.target.value)}
        placeholder={t("pur.reference")}
        aria-label={t("pur.reference")}
        className="h-10 min-w-0 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm outline-none focus:border-primary-500"
      />
      <input
        value={note}
        maxLength={255}
        onChange={(e) => setNote(e.target.value)}
        placeholder={t("pur.note")}
        aria-label={t("pur.note")}
        className="h-10 min-w-0 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm outline-none focus:border-primary-500"
      />
      <div className="min-w-0 sm:col-span-2">
        <MediaInput
          label={t("pur.files")}
          wide
          value=""
          accept={PURCHASE_FILE_ACCEPT}
          mode="drop"
          onModeChange={keepDrop}
          upload={sendFile}
          onChange={() => undefined}
          disabled={files.length >= 10}
          items={
            files.length > 0 ? (
              <ul className="flex flex-wrap justify-center gap-2">
                {files.map((f) => (
                  <li key={f.url} className="relative w-24">
                    <span className="grid h-24 w-24 place-items-center overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)]">
                      {/\.pdf($|\?)/i.test(f.url) ? (
                        <a href={toAbsolute(f.url)} target="_blank" rel="noreferrer" className="grid h-full w-full place-items-center text-sm font-bold text-primary-600 dark:text-primary-300">
                          PDF
                        </a>
                      ) : (
                        <ImageZoom src={toAbsolute(f.url)} alt={f.name} wrapperClassName="h-full w-full" className="h-24 w-24 object-cover" />
                      )}
                    </span>
                    <button
                      type="button"
                      title={t("common.remove")}
                      aria-label={`${t("common.remove")} ${f.name}`}
                      onClick={() => setFiles((x) => x.filter((y) => y.url !== f.url))}
                      className="absolute end-1 top-1 grid h-6 w-6 place-items-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-danger"
                    >
                      <Icon name="x" size={11} strokeWidth={2.5} />
                    </button>
                    <span className="mt-1 block truncate text-[11px] text-[var(--text-muted)]" title={f.name}>
                      {f.name}
                    </span>
                  </li>
                ))}
              </ul>
            ) : undefined
          }
        />
      </div>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" size="sm" variant="outline" onClick={onCancel} disabled={busy}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" size="sm" loading={busy} disabled={uploading}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}

// ── Receiving ───────────────────────────────────────────────────────────────

function Progress({ label, value, max, thin }: { label: string; value: number; max: number; thin?: boolean }) {
  const pct = max ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className={cn("overflow-hidden rounded-full bg-[var(--surface-muted)]", thin ? "h-1.5" : "h-2")} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={cn("h-full rounded-full transition-[width] duration-300", pct === 100 ? "bg-success" : "bg-warning")} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Also the goods received block of the edit page. */
/** With a `title` it draws its own block, and "Finished" sits in that header. */
export function ReceivePanel({ detail, go, apply, onDone, title }: PanelProps & { onDone?: () => void; title?: string }) {
  const { t } = useI18n();
  const can = useCan();
  const { order, items, deliveries } = detail;
  const open = can("purchases.orders.receive") && !order.deleted && RECEIVABLE.includes(order.status) && order.receivedQty < order.orderedQty;
  const finish = detail.nextStatuses.includes("finished") && can(MOVE_KEY.finished);
  const waiting = order.status === "finished" && order.unhandledQty > 0;
  const [mode, setMode] = React.useState<"all" | "some" | null>(null);

  const finishButton = finish && (
    <Button size="sm" variant="success" className={title ? undefined : "ms-auto"} onClick={() => go("stock")}>
      {t("pur.status.finished")}
    </Button>
  );
  const frame = (body: React.ReactElement): React.ReactElement =>
    title ? (
      <Block title={title} actions={finishButton} className="min-w-0 lg:col-span-5">
        {body}
      </Block>
    ) : (
      body
    );

  if (mode && open) {
    return frame(
      <ReceiveForm
        all={mode === "all"}
        orderId={order.id}
        since={dayOf(order.createdAt)}
        items={items}
        apply={apply}
        onBack={() => setMode(null)}
        onSaved={() => {
          setMode(null);
          onDone?.();
        }}
      />,
    );
  }
  return frame(
    <div className="flex flex-col gap-4">
      <div>
        <div className="mb-1.5 flex items-center justify-between text-sm font-semibold">
          <span>{t("pur.received")}</span>
          <span className="tabular-nums">{order.receivedQty} / {order.orderedQty}</span>
        </div>
        <Progress label={t("pur.received")} value={order.receivedQty} max={order.orderedQty} />
      </div>
      {waiting && (
        <Alert tone="warning">
          <span className="flex flex-wrap items-center justify-between gap-2">
            {t("pur.notInStockN", { n: order.unhandledQty })}
            {can("purchases.orders.finish") && (
              <Button size="sm" variant="warning" onClick={() => go("stock")}>
                {t("pur.addToStock")}
              </Button>
            )}
          </span>
        </Alert>
      )}
      {deliveries.length === 0 ? (
        <EmptyNote>{t("pur.noDeliveries")}</EmptyNote>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {deliveries.map((d) => (
            <li key={d.id} className="rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-2 text-sm">
              <p className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--text-muted)]">
                <b className="text-sm text-[var(--text)]">{shortDate(d.receivedAt)}</b>
                {d.by}
                {d.note && <span>{d.note}</span>}
                <span className="ms-auto font-semibold tabular-nums">{d.lines.reduce((n, l) => n + l.qty, 0)}</span>
              </p>
              <p className="mt-1 flex flex-wrap gap-1.5">
                {d.lines.map((l, i) => (
                  <Pill key={i} tone="success" title={l.productName}>
                    {l.skuCode} x {l.qty}
                  </Pill>
                ))}
              </p>
            </li>
          ))}
        </ul>
      )}
      {(open || (finish && !title)) && (
        <div className="flex flex-wrap gap-2">
          {open && (
            <>
              <Button size="sm" variant="success" onClick={() => setMode("all")}>
                {t("pur.receiveAll")}
              </Button>
              <Button size="sm" variant="warning" onClick={() => setMode("some")}>
                {t("pur.receiveSome")}
              </Button>
            </>
          )}
          {!title && finishButton}
        </div>
      )}
    </div>,
  );
}

function ReceiveForm({
  all,
  orderId,
  since,
  items,
  apply,
  onBack,
  onSaved,
}: {
  /** Start with everything that is left, or with nothing. */
  all: boolean;
  orderId: string;
  /** The order's day: goods can't arrive before it. */
  since: string;
  items: PurchaseItem[];
  apply: (d: PurchaseOrderDetail) => void;
  onBack: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const { busy, run } = useRun();
  const [idemKey] = React.useState(() => crypto.randomUUID());
  const [qty, setQty] = React.useState<Record<string, string>>(() =>
    all ? Object.fromEntries(items.filter((i) => i.receivedQty < i.qty).map((i) => [i.id, String(i.qty - i.receivedQty)])) : {},
  );
  const [date, setDate] = React.useState(today());
  const [note, setNote] = React.useState("");
  const lines = items.map((i) => ({ itemId: i.id, qty: Number(qty[i.id] || 0) })).filter((l) => l.qty > 0);
  const ordered = items.reduce((n, i) => n + i.qty, 0);
  const total = items.reduce((n, i) => n + i.receivedQty, 0) + lines.reduce((n, l) => n + l.qty, 0);
  return (
    <div className="flex flex-col gap-3">
      <div>
        <div className="mb-1.5 flex items-center justify-between text-sm font-semibold">
          <span>{t("pur.received")}</span>
          <span className="tabular-nums">{total} / {ordered}</span>
        </div>
        <Progress label={t("pur.received")} value={total} max={ordered} />
      </div>
      <ul className="flex max-h-[45vh] flex-col gap-2 cs-scroll-thin overflow-y-auto">
        {items.map((i) => {
          const left = i.qty - i.receivedQty;
          const sum = i.receivedQty + Number(qty[i.id] || 0);
          return (
            <li key={i.id} className="rounded-[var(--radius-md)] border border-[var(--border)] p-2.5">
              <label className="flex items-center gap-3 text-sm">
                <span className="min-w-0 flex-1 leading-tight" title={i.productName}>
                  <SkuName item={i} />
                  <Name className="text-xs text-[var(--text-muted)]">{i.productName}</Name>
                </span>
                <span className="text-xs font-semibold tabular-nums">{sum} / {i.qty}</span>
                <input
                  inputMode="numeric"
                  value={qty[i.id] ?? ""}
                  placeholder="0"
                  disabled={left <= 0}
                  aria-label={`${t("pur.receiveNow")} ${i.skuCode} ${i.skuOwner ?? t(`pur.kind.${i.skuKind}`)}`}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, "");
                    setQty((q) => ({ ...q, [i.id]: digits === "" ? "" : String(Math.min(Number(digits), left)) }));
                  }}
                  className="h-9 w-20 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] text-center text-sm font-semibold tabular-nums outline-none focus:border-primary-500 disabled:opacity-50"
                />
              </label>
              <div className="mt-2">
                <Progress thin label={i.skuCode} value={sum} max={i.qty} />
              </div>
            </li>
          );
        })}
      </ul>
      <div className="grid gap-2 sm:grid-cols-[9.5rem_minmax(0,1fr)]">
        <DatePicker aria-label={t("pur.date")} value={date} min={since} max={today()} onChange={(d) => setDate(d ?? today())} />
        <input
          value={note}
          maxLength={255}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t("pur.note")}
          aria-label={t("pur.note")}
          className="h-10 min-w-0 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm outline-none focus:border-primary-500"
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={onBack}>
          {t("common.cancel")}
        </Button>
        <Button
          size="sm"
          loading={busy}
          disabled={lines.length === 0}
          onClick={() =>
            void run(async () => {
              apply(
                await receivePurchaseGoods({
                  orderId,
                  lines,
                  receivedAt: dayMoment(date),
                  note: note.trim() || null,
                  idemKey,
                }),
              );
              notify.success(t("pur.saved"));
              onSaved();
            })
          }
        >
          {t("pur.receive")}
        </Button>
      </div>
    </div>
  );
}

// ── Reset ───────────────────────────────────────────────────────────────────

const RESETS: PurchaseResetType[] = ["supplier_payment", "received_goods", "products", "full"];

/** What to undo, then one confirm. Used for one order and for many. */
export function ResetPicker({ only, busy, onConfirm }: { only?: PurchaseResetType[]; busy: boolean; onConfirm: (type: PurchaseResetType) => void }) {
  const { t } = useI18n();
  const [type, setType] = React.useState<PurchaseResetType | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <div role="radiogroup" aria-label={t("pur.reset")} className="flex flex-col gap-2">
        {(only ?? RESETS).map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={type === r}
            onClick={() => setType(r)}
            className={cn(
              "rounded-[var(--radius-md)] border px-3 py-2.5 text-start transition-colors",
              type === r ? "border-danger bg-danger/10" : "border-[var(--border)] hover:bg-[var(--surface-muted)]",
            )}
          >
            <span className="block text-sm font-semibold">{t(`pur.reset.${r}`)}</span>
            <span className="block text-xs text-[var(--text-muted)]">{t(`pur.resetSub.${r}`)}</span>
          </button>
        ))}
      </div>
      <Button variant="danger" fullWidth className="mt-2" loading={busy} disabled={!type} onClick={() => type && onConfirm(type)}>
        {t("pur.reset")}
      </Button>
    </div>
  );
}

function ResetPanel({ detail, apply, onClose }: PanelProps & { onClose: () => void }) {
  const { t } = useI18n();
  const { busy, run } = useRun();
  return (
    <ResetPicker
      busy={busy}
      only={CLOSED.includes(detail.order.status) ? ["full"] : undefined}
      onConfirm={(type) =>
        void run(async () => {
          apply(await resetPurchaseOrder(detail.order.id, type));
          notify.success(t("pur.saved"));
          onClose();
        })
      }
    />
  );
}

// ── Shipping manifest ───────────────────────────────────────────────────────

const MANIFEST_COLUMNS = ["qty", "cartons", "received"] as const;
type ManifestColumn = (typeof MANIFEST_COLUMNS)[number];
const MANIFEST_LABEL = { qty: "pur.shipping", cartons: "pur.cartons", received: "pur.received" } as const;

function ManifestPanel({ detail }: PanelProps) {
  const { t } = useI18n();
  const { busy, run } = useRun();
  const owners = new Set(detail.items.map((i) => i.skuOwner));
  const [head, setHead] = React.useState({
    client: (owners.size === 1 ? [...owners][0] : null) ?? "YallahSell",
    station: "QuikSilver",
    codes: detail.order.codes.join(", "),
  });
  const [rows, setRows] = React.useState(() =>
    Object.fromEntries(
      // Only a start, every box can be changed: what is still to come, and what arrived.
      detail.items.map((i) => [i.id, { qty: String(Math.max(0, i.qty - i.receivedQty)), cartons: "", received: String(i.receivedQty) }]),
    ),
  );
  const put = (id: string, k: ManifestColumn, v: string): void =>
    setRows((r) => ({ ...r, [id]: { ...r[id], [k]: v.replace(/\D/g, "").slice(0, 6) } }));
  const box = "h-9 w-20 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] text-center text-sm tabular-nums outline-none focus:border-primary-500";
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {(["client", "station", "codes"] as const).map((k) => (
          <label key={k} className="min-w-0 text-sm font-medium">
            <span className="mb-1 block">{t(`pur.${k}`)}</span>
            <input
              value={head[k]}
              maxLength={k === "codes" ? 500 : 160}
              onChange={(e) => setHead((h) => ({ ...h, [k]: e.target.value }))}
              className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-normal outline-none focus:border-primary-500"
            />
          </label>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className={TH}>{t("pur.product")}</th>
              {MANIFEST_COLUMNS.map((k) => (
                <th key={k} className={TH}>{t(MANIFEST_LABEL[k])}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {detail.items.map((i) => (
              <tr key={i.id} className="border-t border-[var(--border)]">
                <td className={TD}>
                  <SkuName item={i} /> <span className="text-[var(--text-muted)]">{i.productName}</span>
                </td>
                {MANIFEST_COLUMNS.map((k) => (
                  <td key={k} className={TD}>
                    <input className={box} inputMode="numeric" aria-label={`${t(MANIFEST_LABEL[k])} ${i.skuCode}`} value={rows[i.id]?.[k] ?? ""} onChange={(e) => put(i.id, k, e.target.value)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button
        className="self-end"
        loading={busy}
        onClick={() =>
          void run(() =>
            runExport(() =>
              startManifestExport({
                orderId: detail.order.id,
                client: head.client.trim() || null,
                courier: head.station.trim() || null,
                codes: head.codes.split(/[,،]/).map((c) => c.trim()).filter(Boolean),
                lines: detail.items.map((i) => ({
                  itemId: i.id,
                  qty: Number(rows[i.id]?.qty || 0),
                  cartons: rows[i.id]?.cartons ? Number(rows[i.id].cartons) : null,
                  received: Number(rows[i.id]?.received || 0),
                })),
              }),
            ),
          )
        }
      >
        {t("pur.download")}
      </Button>
    </div>
  );
}
