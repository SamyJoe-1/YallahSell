"use client";

import * as React from "react";
import Link from "next/link";
import { Reorder } from "framer-motion";
import { ArrowDown, ArrowUp, Check, CheckCheck, Copy, ExternalLink, Eye, MoreHorizontal, Pencil, Plus, X } from "lucide-react";
import { Switch } from "@/components/ui/Switch";
import { Pill } from "@/components/table/cells";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { formatMoney } from "@/lib/api/wallet";
import {
  duplicateLandingPage,
  reviewLandingPage,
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
 * place in the store (drag the row, or the arrows), and a small menu for the
 * rest. Reviewers (`landing-pages.review`) approve / reject right here: inline
 * on an "In review" row, or "Approve all" while anything is waiting.
 */
export function ProductsTab({
  s,
  merchantId,
  mayReview = false,
  onChanged,
  sub,
  go,
}: {
  s: StoreSettings;
  merchantId?: string;
  isStaff: boolean;
  /** `landing-pages.review` — may approve / reject. */
  mayReview?: boolean;
  onChanged: () => void;
  /** `new` | a page id → the product form, inside this same tab. */
  sub?: string;
  go: (tab: HubTab, sub?: string) => void;
}) {
  const { t } = useI18n();
  const [rows, setRows] = React.useState<StorePageRow[]>(s.pages);
  const [menu, setMenu] = React.useState<string | null>(null);
  const [rejecting, setRejecting] = React.useState<string | null>(null);
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  // The order last saved — a drag persists only when it actually changed it.
  const saved = React.useRef(s.pages.map((p) => p.id).join());
  const latest = React.useRef(rows);
  React.useEffect(() => {
    latest.current = rows;
  }, [rows]);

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

  const persist = async (next: StorePageRow[], prev: StorePageRow[] = rows) => {
    setRows(next);
    try {
      await setStorePages(next.map((p) => ({ id: p.id, visible: p.storeVisible })), merchantId);
      saved.current = next.map((p) => p.id).join();
    } catch (e) {
      setRows(prev);
      notify.error(friendlyMessage(e).message);
    }
  };

  /** Drag released: save the new order once (not on every frame of the drag). */
  const dropped = () => {
    const now = latest.current;
    if (now.map((p) => p.id).join() === saved.current) return;
    const before = saved.current.split(",");
    const prev = before.map((id) => now.find((r) => r.id === id)!).filter(Boolean);
    void persist(now, prev);
  };

  const review = async (id: string, status: "approved" | "rejected", why?: string) => {
    setBusy(id);
    try {
      await reviewLandingPage(id, status, why);
      setRows((r) => r.map((x) => (x.id === id ? { ...x, status } : x)));
      setRejecting(null);
      setReason("");
      notify.success(t(status === "approved" ? "lp.approved" : "lp.rejected"));
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusy(null);
    }
  };

  const pending = rows.filter((r) => r.status === "pending");
  const approveAll = async () => {
    setBusy("all");
    let ok = 0;
    for (const r of pending) {
      try {
        await reviewLandingPage(r.id, "approved");
        ok++;
        setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, status: "approved" } : x)));
      } catch (e) {
        notify.error(`${r.title}: ${friendlyMessage(e).message}`);
      }
    }
    setBusy(null);
    if (ok) notify.success(t("hub.products.approvedN").replace("{n}", String(ok)));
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
          {mayReview && pending.length > 0 ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void approveAll()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-md)] border border-success/40 bg-success/10 px-3 text-sm font-semibold text-success hover:bg-success/15 disabled:opacity-60"
            >
              <CheckCheck className="h-4 w-4" /> {t("hub.products.approveAll")} ({pending.length})
            </button>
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
        <Reorder.Group as="ul" axis="y" values={rows} onReorder={setRows} className="flex flex-col">
          {rows.map((p, i) => {
            const live = p.status === "approved";
            return (
              <Reorder.Item
                as="li"
                key={p.id}
                value={p}
                onDragEnd={dropped}
                // Smooth, Trello-like: the row lifts while dragged and the
                // others glide out of its way (layout spring), never jump.
                transition={{ type: "spring", stiffness: 500, damping: 40 }}
                whileDrag={{ scale: 1.015, boxShadow: "0 12px 30px rgba(0,0,0,.28)", zIndex: 10 }}
                className="relative flex cursor-grab items-center gap-3 rounded-[var(--radius-md)] border-b border-[var(--border)] bg-[var(--surface)] px-1 py-2.5 active:cursor-grabbing"
              >
                {p.thumbnail ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.thumbnail} alt="" className="h-11 w-11 shrink-0 rounded-[var(--radius-sm)] border border-[var(--border)] object-cover" />
                ) : (
                  <span className="h-11 w-11 shrink-0 rounded-[var(--radius-sm)] bg-[var(--surface-muted)]" />
                )}
                <button type="button" onClick={() => go("products", p.id)} className="min-w-0 flex-1 cursor-pointer text-start">
                  <span className="block truncate text-sm font-medium hover:underline">{p.title}</span>
                  <span className="block truncate text-xs text-[var(--text-muted)]">
                    {p.countryCode}
                    {p.priceFrom ? ` · ${formatMoney(p.priceFrom.amount, p.priceFrom.currencyCode)}` : ""}
                  </span>
                </button>
                <span className="flex items-center gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
                  <Pill tone={STATUS_TONE[p.status]}>{t(STATUS_LABEL[p.status])}</Pill>
                  {mayReview && p.status === "pending" ? (
                    <>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void review(p.id, "approved")}
                        title={t("act.approve")}
                        className="inline-flex h-6 items-center gap-1 rounded-full bg-success/15 px-2 text-xs font-semibold text-success hover:bg-success/25 disabled:opacity-60"
                      >
                        <Check className="h-3 w-3" /> {t("act.approve")}
                      </button>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => {
                          setRejecting(rejecting === p.id ? null : p.id);
                          setReason("");
                        }}
                        title={t("act.reject")}
                        className="inline-flex h-6 items-center gap-1 rounded-full bg-danger/15 px-2 text-xs font-semibold text-danger hover:bg-danger/25 disabled:opacity-60"
                      >
                        <X className="h-3 w-3" /> {t("act.reject")}
                      </button>
                    </>
                  ) : null}
                </span>
                <label className="hidden items-center gap-2 text-xs text-[var(--text-body)] sm:flex" onPointerDown={(e) => e.stopPropagation()}>
                  <Switch
                    checked={p.storeVisible}
                    onCheckedChange={(v) => void persist(rows.map((r) => (r.id === p.id ? { ...r, storeVisible: v } : r)))}
                    aria-label={t("store.show")}
                  />
                  {t("hub.products.onStore")}
                </label>
                <span className="hidden flex-col gap-1 sm:flex" onPointerDown={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    disabled={i === 0}
                    className="grid h-5 w-5 place-items-center rounded-full border border-[var(--border)] text-[var(--text-muted)] transition-colors hover:border-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-30"
                    onClick={() => move(i, -1)}
                    aria-label="↑"
                  >
                    <ArrowUp className="h-2.5 w-2.5" />
                  </button>
                  <button
                    type="button"
                    disabled={i === rows.length - 1}
                    className="grid h-5 w-5 place-items-center rounded-full border border-[var(--border)] text-[var(--text-muted)] transition-colors hover:border-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-30"
                    onClick={() => move(i, 1)}
                    aria-label="↓"
                  >
                    <ArrowDown className="h-2.5 w-2.5" />
                  </button>
                </span>
                <div className="relative" onPointerDown={(e) => e.stopPropagation()}>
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
                {rejecting === p.id ? (
                  <div
                    className="absolute end-12 top-full z-30 mt-1 flex w-80 flex-col gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-3 shadow-lg"
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <textarea
                      autoFocus
                      rows={2}
                      maxLength={500}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder={t("hub.products.rejectReason")}
                      className="w-full resize-none rounded-[var(--radius-sm)] border border-[var(--border)] bg-transparent px-2 py-1.5 text-sm"
                    />
                    <div className="flex justify-end gap-2">
                      <button type="button" className="px-2 text-xs text-[var(--text-muted)]" onClick={() => setRejecting(null)}>
                        {t("act.cancel")}
                      </button>
                      <button
                        type="button"
                        disabled={!reason.trim() || busy !== null}
                        onClick={() => void review(p.id, "rejected", reason.trim())}
                        className="rounded-full bg-danger px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        {t("act.reject")}
                      </button>
                    </div>
                  </div>
                ) : null}
              </Reorder.Item>
            );
          })}
        </Reorder.Group>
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
