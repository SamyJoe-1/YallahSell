"use client";

import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CARD_ICON, Card, DARK_CARD, DARK_VALUE, DarkLine, TONE_SKIN, type CardTone } from "@/app/(dash)/orders/OrderStatusStrip";
import { Card as BigCard } from "@/app/(dash)/traders/[id]/wallet/TraderWalletCards";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { Icon } from "@/components/shell/icons";
import { cn } from "@/lib/cn";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { fetchPurchaseOrderSummary, type PurchaseAnalytics, type PurchaseOrdersSummary, type PurchaseStatus } from "@/lib/api/purchases";
import { MovingMark, money } from "./ui";

/**
 * The cards above the purchase orders: the Orders page's cards, with the
 * purchase statuses and money. A click filters the list through `?cards=`.
 */
interface Group {
  key: string;
  labelKey: MessageKey;
  statuses?: PurchaseStatus[];
  tone: CardTone;
  icon: React.ReactNode;
}

const GROUPS: Group[] = [
  { key: "all", labelKey: "orders.tab.all", tone: "neutral", icon: CARD_ICON.all },
  { key: "pending", labelKey: "pur.status.pending", statuses: ["pending"], tone: "info", icon: CARD_ICON.pending },
  { key: "payment_approval", labelKey: "pur.cardPayment", statuses: ["payment_approval"], tone: "warning", icon: CARD_ICON.wfd },
  { key: "cancelled", labelKey: "pur.status.cancelled", statuses: ["cancelled"], tone: "danger", icon: CARD_ICON.cancelled },
  { key: "processing", labelKey: "pur.status.processing", statuses: ["processing"], tone: "violet", icon: CARD_ICON.dip },
  { key: "receiving", labelKey: "pur.receiving", tone: "warning", icon: <Icon name="warehouses" size={40} strokeWidth={1.6} /> },
  { key: "finished", labelKey: "pur.status.finished", statuses: ["finished"], tone: "success", icon: CARD_ICON.delivered },
];

/** The payment pills that filter the list. */
const PAY_KEYS = ["credit", "paid"] as const;

const PILL = {
  amber: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  emerald: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
  rose: "bg-rose-500/15 text-rose-800 dark:text-rose-300",
  primary: "bg-primary-500/15 text-primary-800 dark:text-primary-300",
  violet: "bg-violet-500/15 text-violet-800 dark:text-violet-300",
};

function CardPill({ icon, label, value, skin, active, onClick }: { icon?: React.ReactNode; label: string; value: string; skin: keyof typeof PILL; active?: boolean; onClick?: () => void }) {
  const cls = cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs", PILL[skin]);
  const body = (
    <>
      {icon ? <span className="inline-flex items-center gap-1 font-medium">{icon}{label}</span> : <span className="font-medium">{label}</span>}
      <span className="font-bold tabular-nums">{value}</span>
    </>
  );
  if (!onClick) return <span className={cls}>{body}</span>;
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={cn(cls, "cursor-pointer transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current", active && "ring-2 ring-current")}>
      {body}
    </button>
  );
}

/** What a card adds to the list's own filters. */
export function cardFilter(key: string | null, q: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(q);
  const group = GROUPS.find((g) => g.key === key);
  const pay = PAY_KEYS.find((k) => k === key);
  if (group?.statuses) {
    next.delete("statuses");
    group.statuses.forEach((s) => next.append("statuses", s));
  }
  if (key === "receiving") {
    next.delete("statuses");
    next.append("statuses", "processing");
    next.set("receiving", "any");
  }
  if (pay) next.set("payments", pay);
  return next;
}

export function PurchaseStatusStrip({ query, view, refreshKey }: { query: string | null; view?: PurchaseStatus; refreshKey: number }) {
  const { t } = useI18n();
  const router = useAppRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const card = params.get("cards");
  const active = card ?? view ?? "all";
  // A status card narrows the money; a payment pill does not, so both stay comparable.
  const narrowed = PAY_KEYS.some((k) => k === active) ? null : active;

  const [data, setData] = React.useState<PurchaseOrdersSummary | null>(null);
  React.useEffect(() => {
    if (query === null) return;
    let gone = false;
    const q = cardFilter(narrowed, new URLSearchParams(query));
    fetchPurchaseOrderSummary(q)
      .then((d) => !gone && setData(d))
      .catch(() => !gone && setData(null));
    return () => {
      gone = true;
    };
  }, [query, narrowed, refreshKey]);

  const count = (g: Group): number | null => {
    if (!data) return null;
    if (g.key === "receiving") return data.receiving;
    return data.byStatus.reduce((n, s) => (!g.statuses || g.statuses.includes(s.status) ? n + s.orders : n), 0);
  };

  const go = (key: string): void => {
    const next = new URLSearchParams(params.toString());
    next.delete("view");
    next.delete("page");
    if (key === "all" || key === card) next.delete("cards");
    else next.set("cards", key);
    router.replace(`${pathname}?${next.toString()}`);
  };

  return (
    <div className="space-y-2">
      <div className="hidden gap-2 sm:grid sm:grid-cols-4 xl:grid-cols-7 [&>*:first-child]:col-span-2 xl:[&>*:first-child]:col-span-1">
        {GROUPS.map((g) => (
          <Card key={g.key} label={t(g.labelKey)} count={count(g)} skin={TONE_SKIN[g.tone]} icon={g.icon} active={active === g.key} onClick={() => go(g.key)} />
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:hidden">
        {[GROUPS.slice(0, 4), GROUPS.slice(4)].map((column, i) => (
          <div key={i} className={cn(DARK_CARD, "flex flex-col gap-0.5")}>
            {column.map((g) => (
              <DarkLine key={g.key} label={t(g.labelKey)} value={String(count(g) ?? "…")} valueClass={DARK_VALUE[g.tone]} icon={g.icon} active={active === g.key} onClick={() => go(g.key)} />
            ))}
          </div>
        ))}
      </div>

      <PurchaseMoneyCards data={data} active={active} onPay={go} />
    </div>
  );
}

export type PurchaseCardNumbers = Pick<PurchaseOrdersSummary, "currencyCode" | "total" | "paid" | "credit" | "buying" | "margin" | "totalOrders" | "pieces" | "piecesReceiving" | "piecesReceived"> & { selling: string | null };

/** Payments, Margin Profit and Sourcing. With `onPay` the payment pills filter the list. */
export function PurchaseMoneyCards({ data, active, onPay }: { data: PurchaseCardNumbers | null; active?: string; onPay?: (key: string) => void }) {
  const { t } = useI18n();
  const cash = (v?: string | null): string => (data ? money(v ?? "0", data.currencyCode) : "…");
  const bare = (v?: string | null): string => (data ? money(v ?? "0") : "…");
  const pcs = (v?: number): string => (v == null ? "…" : v.toLocaleString("en-US"));
  const orders = data ? `${data.totalOrders} ${t("orders.money.orders")}` : "…";
  const cur = data?.currencyCode ?? "";
  const loss = data?.margin?.startsWith("-") ?? false;
  // No right to see a number = no card or pill for it.
  const showTotal = !data || data.total !== null;
  const showPaid = !data || data.paid !== null;
  const showMargin = !data || data.margin !== null;
  const cards = 1 + Number(showTotal) + Number(showMargin);

  return (
    <div className={cn("grid gap-2.5", cards === 2 && "md:grid-cols-2", cards === 3 && "md:grid-cols-2 lg:grid-cols-3 md:max-lg:[&>*:last-child]:col-span-2")}>
      {showTotal && (
        <BigCard label={t("pur.payments")} sub={orders} value={bare(data?.total)} unit={cur} skin="bg-amber-50 dark:bg-amber-500/10" text="text-amber-700 dark:text-amber-300">
          {showPaid && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <CardPill skin="rose" label={t("pur.credit")} value={cash(data?.credit)} active={active === "credit"} onClick={onPay && (() => onPay("credit"))} />
              <CardPill skin="emerald" label={t("pur.paid")} value={cash(data?.paid)} active={active === "paid"} onClick={onPay && (() => onPay("paid"))} />
            </div>
          )}
        </BigCard>
      )}
      {showMargin && (
        <BigCard
          label={t("pur.marginProfit")}
          sub={orders}
          value={bare(data?.margin)}
          unit={cur}
          skin={loss ? "bg-red-50 dark:bg-red-500/10" : "bg-emerald-50 dark:bg-emerald-500/10"}
          text={loss ? "text-red-700 dark:text-red-300" : "text-emerald-700 dark:text-emerald-300"}
        >
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <CardPill skin="amber" label={t("pur.buyShort")} value={cash(data?.buying)} />
            <CardPill skin="primary" label={t("pur.sellShort")} value={cash(data?.selling)} />
          </div>
        </BigCard>
      )}
      <BigCard label={t("pur.sourcing")} sub={orders} value={pcs(data?.pieces)} unit={t("pur.pcs")} skin="bg-violet-50 dark:bg-violet-500/10" text="text-violet-700 dark:text-violet-300">
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <CardPill skin="amber" label={t("pur.receiving")} value={pcs(data?.piecesReceiving)} />
          <CardPill skin="emerald" label={t("pur.received")} value={pcs(data?.piecesReceived)} />
        </div>
      </BigCard>
    </div>
  );
}

/** The analytics page's status cards. Everything here counts orders, never pieces. */
export function PurchaseStatusCards({ data }: { data: PurchaseAnalytics | null }) {
  const { t } = useI18n();
  const n = (v?: number): string => (v === undefined ? "…" : v.toLocaleString("en-US"));
  const of = (...statuses: PurchaseStatus[]): string => n(data?.byStatus.reduce((sum, s) => (statuses.length === 0 || statuses.includes(s.status) ? sum + s.orders : sum), 0));
  const unit = t("orders.money.orders");
  return (
    <div className="grid gap-2.5 md:grid-cols-2">
      <BigCard label={t("pur.totalOrders")} value={of()} unit={unit} skin="bg-primary-50 dark:bg-primary-500/10" text="text-primary-700 dark:text-primary-300">
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <CardPill skin="primary" icon={<MovingMark of="pending" />} label={t("pur.status.pending")} value={of("pending")} />
          <CardPill skin="rose" icon={<MovingMark of="cancelled" />} label={t("pur.status.cancelled")} value={of("cancelled")} />
          <CardPill skin="amber" icon={<MovingMark of="payment_approval" />} label={t("pur.cardPayment")} value={of("payment_approval")} />
          <CardPill skin="violet" icon={<MovingMark of="processing" />} label={t("pur.sourcing")} value={of("processing", "finished")} />
        </div>
      </BigCard>
      <BigCard label={t("pur.status.processing")} value={of("processing")} unit={unit} skin="bg-violet-50 dark:bg-violet-500/10" text="text-violet-700 dark:text-violet-300">
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <CardPill skin="rose" icon={<MovingMark of="notReceived" />} label={t("pur.nonReceived")} value={n(data?.receivedNone)} />
          <CardPill skin="amber" icon={<MovingMark of="partlyReceived" />} label={t("pur.partial")} value={n(data?.receivedPartly)} />
          <CardPill skin="primary" icon={<MovingMark of="received" />} label={t("pur.received")} value={n(data?.receivedFully)} />
          <CardPill skin="emerald" icon={<MovingMark of="finished" />} label={t("pur.status.finished")} value={of("finished")} />
        </div>
      </BigCard>
    </div>
  );
}
