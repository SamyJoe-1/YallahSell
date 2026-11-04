"use client";

import * as React from "react";
import Link from "next/link";
import {
  Banknote,
  CheckCircle2,
  Circle,
  Eye,
  Package,
  Palette,
  Plus,
  ShoppingBag,
  ShoppingCart,
  TrendingUp,
} from "lucide-react";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { formatMoney } from "@/lib/api/wallet";
import type { StoreSettings } from "@/lib/api/landing";
import { Kpi, Panel } from "./hub-ui";
import type { HubTab } from "./StoreHub";

/**
 * The hub's landing view: the five numbers a seller checks every morning, a
 * setup checklist that disappears once the store is complete, and the two
 * actions he takes most (add a product, open the store).
 */
export function OverviewTab({
  s,
  go,
  merchantId,
}: {
  s: StoreSettings;
  go: (tab: HubTab, sub?: string) => void;
  merchantId?: string;
}) {
  const { t } = useI18n();
  const st = s.stats;
  const cvr = st.views30d ? ((st.orders30d / st.views30d) * 100).toFixed(1) : null;
  // One line per currency, zero amounts dropped — joined on one line it
  // overflowed the card and got cut ("28.00 KWD · 0.00 S…").
  const earned = st.revenue30d.filter((m) => Number(m.amount) !== 0);
  const revenue = earned.length ? (
    <span className="flex flex-col">
      {earned.map((m) => (
        <span key={m.currencyCode} className="whitespace-nowrap">
          {formatMoney(m.amount, m.currencyCode)}
        </span>
      ))}
    </span>
  ) : (
    "0"
  );

  const checklist: { done: boolean; label: MessageKey; tab: HubTab; sub?: string }[] = [
    { done: Boolean(s.logoUrl), label: "hub.check.logo", tab: "settings", sub: "brand" },
    { done: st.livePages > 0, label: "hub.check.product", tab: "products" },
    {
      done: !s.layout.generated || s.layout.heroSlides.length > 0,
      label: "hub.check.design",
      tab: "design",
      sub: "hero",
    },
    { done: Boolean(s.whatsapp), label: "hub.check.whatsapp", tab: "settings", sub: "contact" },
    { done: s.pixels.length > 0, label: "hub.check.pixels", tab: "settings", sub: "tracking" },
  ];
  const doneCount = checklist.filter((c) => c.done).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi icon={Eye} label={t("hub.kpi.views")} value={st.views30d.toLocaleString()} sub={t("hub.kpi.30d")} />
        <Kpi icon={ShoppingBag} label={t("hub.kpi.orders")} value={st.orders30d.toLocaleString()} sub={t("hub.kpi.30d")} />
        <Kpi icon={TrendingUp} label={t("lp.funnel.cvr")} value={cvr ? `${cvr}%` : "—"} sub={t("lp.funnel.cvrHint")} />
        <Kpi icon={Banknote} label={t("hub.kpi.revenue")} value={revenue} sub={t("hub.kpi.30d")} />
        <Kpi
          icon={ShoppingCart}
          label={t("nav.landingLeads")}
          value={st.openLeads.toLocaleString()}
          sub={t("hub.kpi.toCall")}
          tone={st.openLeads ? "warning" : "default"}
          onClick={() => go("abandoned")}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        {doneCount < checklist.length ? (
          <Panel
            title={t("hub.check.title")}
            hint={t("hub.check.progress").replace("{n}", String(doneCount)).replace("{t}", String(checklist.length))}
          >
            <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-[var(--surface-muted)]">
              <div
                className="h-full rounded-full bg-[var(--brand)] transition-all"
                style={{ width: `${(doneCount / checklist.length) * 100}%` }}
              />
            </div>
            <ul className="flex flex-col">
              {checklist.map((c) => (
                <li key={c.label} className="flex items-center gap-3 border-t border-[var(--border)] py-2.5 first:border-0">
                  {c.done ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />
                  ) : (
                    <Circle className="h-5 w-5 shrink-0 text-[var(--text-faint)]" />
                  )}
                  <span className={c.done ? "flex-1 text-sm text-[var(--text-muted)] line-through" : "flex-1 text-sm"}>
                    {t(c.label)}
                  </span>
                  {!c.done ? (
                    <button
                      type="button"
                      onClick={() => go(c.tab, c.sub)}
                      className="text-xs font-semibold text-[var(--brand)] hover:underline"
                    >
                      {t("hub.check.do")}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </Panel>
        ) : (
          <Panel title={t("hub.check.complete")} hint={t("hub.check.completeHint")}>
            <div className="flex items-center gap-2 text-sm text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" /> {t("hub.check.allDone")}
            </div>
          </Panel>
        )}

        <Panel title={t("hub.quick")}>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => go("products", "new")}
              className="flex items-center gap-2 rounded-[var(--radius-md)] bg-[var(--brand)] px-3 py-2.5 text-sm font-semibold text-white hover:brightness-110"
            >
              <Plus className="h-4 w-4" /> {t("hub.products.add")}
            </button>
            <QuickLink icon={Package} label={t("hub.tab.products")} sub={`${st.livePages} ${t("lp.status.approved")} · ${st.pendingPages} ${t("lp.status.pending")}`} onClick={() => go("products")} />
            <QuickLink icon={Palette} label={t("hub.tab.design")} onClick={() => go("design")} />
          </div>
        </Panel>
      </div>
    </div>
  );
}

function QuickLink({
  icon: Icon,
  label,
  sub,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  sub?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-2.5 text-start text-sm font-medium hover:border-[var(--brand)]"
    >
      <Icon className="h-4 w-4 text-[var(--text-muted)]" />
      <span className="flex-1">{label}</span>
      {sub ? <span className="text-xs text-[var(--text-muted)]">{sub}</span> : null}
    </button>
  );
}
