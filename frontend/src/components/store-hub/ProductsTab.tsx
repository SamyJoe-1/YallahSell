"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Copy, ExternalLink, Eye, MoreHorizontal, Pencil, Plus, ShieldCheck } from "lucide-react";
import { Switch } from "@/components/ui/Switch";
import { Pill } from "@/components/table/cells";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { formatMoney } from "@/lib/api/wallet";
import {
  duplicateLandingPage,
  setStorePages,
  STATUS_LABEL,
  STATUS_TONE,
  type StorePageRow,
  type StoreSettings,
} from "@/lib/api/landing";
import { Panel } from "./hub-ui";
import { StoreProductForm } from "./StoreProductForm";
import type { HubTab } from "./StoreHub";

const STORE_ORIGIN = process.env.NEXT_PUBLIC_CATALOG_URL ?? "";

/**
 * Products = his landing pages. One compact row each: what it is, whether it
 * is live, whether it shows on the store (one switch, saved instantly), its
 * place in the store (arrows), and a small menu for the rest. The heavy
 * cross-merchant review table stays at /landing-pages for staff.
 */
export function ProductsTab({
  s,
  merchantId,
  isStaff,
  onChanged,
  sub,
  go,
}: {
  s: StoreSettings;
  merchantId?: string;
  isStaff: boolean;
  onChanged: () => void;
  /** `new` | a page id → the product form, inside this same tab. */
  sub?: string;
  go: (tab: HubTab, sub?: string) => void;
}) {
  const { t } = useI18n();
  const [rows, setRows] = React.useState<StorePageRow[]>(s.pages);
  const [menu, setMenu] = React.useState<string | null>(null);

  if (sub) {
    return (
      <StoreProductForm
        s={s}
        merchantId={merchantId}
        pageId={sub === "new" ? undefined : sub}
        onClose={() => go("products")}
        onSaved={() => {
          go("products");
          onChanged();
        }}
      />
    );
  }

  const persist = async (next: StorePageRow[]) => {
    const prev = rows;
    setRows(next);
    try {
      await setStorePages(next.map((p) => ({ id: p.id, visible: p.storeVisible })), merchantId);
    } catch (e) {
      setRows(prev);
      notify.error(friendlyMessage(e).message);
    }
  };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    void persist(next);
  };

  const storeBase = s.publicUrl;
  const origin = storeBase ? new URL(storeBase).origin : STORE_ORIGIN;

  return (
    <Panel
      title={t("hub.products.title")}
      hint={t("hub.products.hint")}
      action={
        <div className="flex items-center gap-2">
          {isStaff ? (
            <Link href="/landing-pages" className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-body)] hover:underline">
              <ShieldCheck className="h-3.5 w-3.5" /> {t("hub.products.review")}
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => go("products", "new")}
            className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--brand)] px-3 text-sm font-semibold text-white hover:brightness-110"
          >
            <Plus className="h-4 w-4" /> {t("hub.products.add")}
          </button>
        </div>
      }
    >
      {rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-[var(--text-muted)]">
          {t("hub.onb.noProducts")}
        </div>
      ) : (
        <ul className="divide-y divide-[var(--border)]">
          {rows.map((p, i) => {
            const live = p.status === "approved";
            return (
              <li key={p.id} className="flex items-center gap-3 py-2.5">
                {p.thumbnail ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.thumbnail} alt="" className="h-11 w-11 shrink-0 rounded-[var(--radius-sm)] border border-[var(--border)] object-cover" />
                ) : (
                  <span className="h-11 w-11 shrink-0 rounded-[var(--radius-sm)] bg-[var(--surface-muted)]" />
                )}
                <button type="button" onClick={() => go("products", p.id)} className="min-w-0 flex-1 text-start">
                  <span className="block truncate text-sm font-medium hover:underline">{p.title}</span>
                  <span className="block truncate text-xs text-[var(--text-muted)]">
                    {p.countryCode}
                    {p.priceFrom ? ` · ${formatMoney(p.priceFrom.amount, p.priceFrom.currencyCode)}` : ""}
                  </span>
                </button>
                <Pill tone={STATUS_TONE[p.status]}>{t(STATUS_LABEL[p.status])}</Pill>
                <label className="hidden items-center gap-2 text-xs text-[var(--text-body)] sm:flex">
                  <Switch
                    checked={p.storeVisible}
                    onCheckedChange={(v) => void persist(rows.map((r) => (r.id === p.id ? { ...r, storeVisible: v } : r)))}
                    aria-label={t("store.show")}
                  />
                  {t("hub.products.onStore")}
                </label>
                <span className="hidden flex-col sm:flex">
                  <button type="button" className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text)]" onClick={() => move(i, -1)} aria-label="↑">
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text)]" onClick={() => move(i, 1)} aria-label="↓">
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </span>
                <div className="relative">
                  <button
                    type="button"
                    className="grid h-8 w-8 place-items-center rounded-[var(--radius-sm)] hover:bg-[var(--surface-muted)]"
                    onClick={() => setMenu(menu === p.id ? null : p.id)}
                    aria-label={t("act.options")}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                  {menu === p.id ? (
                    <>
                      <div className="fixed inset-0 z-20" onClick={() => setMenu(null)} />
                      <div className="absolute end-0 top-9 z-30 w-52 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] py-1 text-sm shadow-lg">
                        <MenuItem
                          icon={Pencil}
                          label={t("act.edit")}
                          onClick={() => {
                            setMenu(null);
                            go("products", p.id);
                          }}
                        />
                        {live && s.slug ? (
                          <MenuItem icon={Eye} label={t("hub.products.viewStore")} href={`${origin}/s/${s.slug}/p/${p.slug}`} external />
                        ) : null}
                        {live ? <MenuItem icon={ExternalLink} label={t("hub.products.viewLanding")} href={`${origin}/lp/${p.slug}`} external /> : null}
                        <MenuItem
                          icon={Copy}
                          label={t("act.duplicate")}
                          onClick={async () => {
                            setMenu(null);
                            try {
                              const c = await duplicateLandingPage(p.id);
                              notify.success(t("lp.duplicated").replace("{slug}", `/lp/${c.slug}`));
                              onChanged();
                            } catch (e) {
                              notify.error(friendlyMessage(e).message);
                            }
                          }}
                        />
                        <div className="flex items-center justify-between px-3 py-2 sm:hidden">
                          {t("hub.products.onStore")}
                          <Switch
                            checked={p.storeVisible}
                            onCheckedChange={(v) => void persist(rows.map((r) => (r.id === p.id ? { ...r, storeVisible: v } : r)))}
                            aria-label={t("store.show")}
                          />
                        </div>
                      </div>
                    </>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function MenuItem({
  icon: Icon,
  label,
  href,
  external,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  href?: string;
  external?: boolean;
  onClick?: () => void;
}) {
  const cls = "flex w-full items-center gap-2 px-3 py-2 text-start hover:bg-[var(--surface-muted)]";
  if (href) {
    return external ? (
      <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
        <Icon className="h-4 w-4 text-[var(--text-muted)]" /> {label}
      </a>
    ) : (
      <Link href={href} className={cls}>
        <Icon className="h-4 w-4 text-[var(--text-muted)]" /> {label}
      </Link>
    );
  }
  return (
    <button type="button" className={cls} onClick={onClick}>
      <Icon className="h-4 w-4 text-[var(--text-muted)]" /> {label}
    </button>
  );
}
