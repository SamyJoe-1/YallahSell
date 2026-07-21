"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { useResource } from "@/lib/useResource";
import { InlineError } from "@/components/feedback/Fallbacks";
import { Icon, type IconName } from "./icons";

type NotifCategory = "orders" | "products" | "system";

export interface Notification {
  id: string;
  category: NotifCategory;
  title: string;
  body: string;
  time: string;
  read: boolean;
  icon: IconName;
}

/** TODO(api): replace with the realtime notifications feed once it ships. */
const DEMO_NOTIFICATIONS: Notification[] = [
  { id: "n1", category: "orders", icon: "orders", title: "New order #CS-1043", body: "Rana Diab · 2 items · $96.00 (COD)", time: "2m", read: false },
  { id: "n2", category: "orders", icon: "delivery", title: "Order #CS-1040 delivered", body: "Confirmed by Speedaf · Casablanca", time: "1h", read: false },
  { id: "n3", category: "products", icon: "products", title: "Low stock warning", body: "Wireless Earbuds Pro — 12 units left", time: "3h", read: false },
  { id: "n4", category: "system", icon: "settings", title: "Weekly payout processed", body: "$1,284.50 sent to your wallet", time: "1d", read: true },
  { id: "n5", category: "products", icon: "chartUp", title: "Product trending", body: "Smart Posture Corrector +38% this week", time: "2d", read: true },
];

const TABS: Array<{ key: "all" | NotifCategory; labelKey: MessageKey }> = [
  { key: "all", labelKey: "notif.all" },
  { key: "orders", labelKey: "notif.orders" },
  { key: "products", labelKey: "notif.products" },
  { key: "system", labelKey: "notif.system" },
];

/**
 * TODO(api): swap this loader for the real feed query. It is deliberately
 * already shaped as an async resource rather than a plain array, so the
 * failure path is built and rendered TODAY — the day the API lands, a backend
 * outage degrades to "couldn't load notifications · Retry" inside the panel
 * instead of taking the navbar (and therefore every dashboard page) down with
 * it. Wiring resilience in after the fact never happens.
 */
async function loadNotifications(): Promise<Notification[]> {
  return DEMO_NOTIFICATIONS;
}

export function useNotifications() {
  const feed = useResource(loadNotifications, [], {
    source: "notifications",
  });
  const [items, setItems] = React.useState<Notification[]>([]);

  // Local read/dismiss state layers on top of the fetched feed. Optimistic by
  // design: marking one read must not wait on a round-trip, and must not fail
  // visibly if that round-trip is what is broken.
  React.useEffect(() => {
    if (feed.data) setItems(feed.data);
  }, [feed.data]);

  return {
    items,
    loading: feed.loading,
    error: feed.error,
    reload: feed.reload,
    unread: items.filter((n) => !n.read).length,
    markRead: (id: string) =>
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n))),
    readAll: () => setItems((prev) => prev.map((n) => ({ ...n, read: true }))),
    clear: (id: string) => setItems((prev) => prev.filter((n) => n.id !== id)),
    clearAll: () => setItems([]),
  };
}

export function NotificationsPanel({
  open,
  onClose,
  notifications,
}: {
  open: boolean;
  onClose: () => void;
  notifications: ReturnType<typeof useNotifications>;
}) {
  const { t } = useI18n();
  const [tab, setTab] = React.useState<"all" | NotifCategory>("all");
  const { items, markRead, readAll, clear, clearAll, error, loading, reload } =
    notifications;
  const visible = tab === "all" ? items : items.filter((n) => n.category === tab);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <>
      {/* Scrim */}
      <div
        onClick={onClose}
        aria-hidden
        className={cn(
          "fixed inset-0 z-[80] bg-[var(--scrim)] transition-opacity duration-300",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-label={t("shell.notifications")}
        data-open={open}
        className="cs-offcanvas cs-glass z-[81] flex w-[min(94vw,400px)] flex-col rounded-s-3xl"
      >
        {/* Header */}
        <header className="flex items-center gap-2 px-5 pb-3 pt-5">
          <h2 className="min-w-0 flex-1 truncate font-display text-[17px] font-bold text-[var(--text-heading)]">
            {t("shell.notifications")}
          </h2>
          <button
            type="button"
            onClick={readAll}
            className="rounded-full px-2.5 py-1 text-[11.5px] font-bold text-[var(--brand)] transition-colors hover:bg-[var(--brand-soft)]"
          >
            {t("shell.readAll")}
          </button>
          <button
            type="button"
            onClick={clearAll}
            className="rounded-full px-2.5 py-1 text-[11.5px] font-bold text-danger transition-colors hover:bg-danger/10"
          >
            {t("shell.clearAll")}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("shell.closeMenu")}
            className="grid h-8 w-8 place-items-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-sunken)]"
          >
            <Icon name="x" size={15} strokeWidth={2.25} />
          </button>
        </header>

        {/* Category tabs (pills) */}
        <div className="mx-5 mb-3 flex gap-1 rounded-full bg-[var(--surface-sunken)]/80 p-1">
          {TABS.map((tb) => {
            const sel = tb.key === tab;
            const count =
              tb.key === "all"
                ? items.filter((n) => !n.read).length
                : items.filter((n) => n.category === tb.key && !n.read).length;
            return (
              <button
                key={tb.key}
                type="button"
                onClick={() => setTab(tb.key)}
                className={cn(
                  "flex flex-1 items-center justify-center gap-1.5 rounded-full px-2 py-1.5 text-[12px] font-bold transition-all",
                  sel
                    ? "bg-[var(--surface-card)] text-[var(--text-heading)] shadow-sm"
                    : "text-[var(--text-muted)] hover:text-[var(--text-heading)]",
                )}
              >
                {t(tb.labelKey)}
                {count > 0 && (
                  <span className="min-w-[16px] rounded-full bg-danger px-1 font-mono text-[9.5px] leading-[15px] text-white">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Records */}
        <div className="cs-scroll-thin min-h-0 flex-1 overflow-y-auto px-3 pb-5">
          {/* Degraded feed: the panel opens, the shell is untouched, and the
              user gets a sentence instead of an empty list that lies about
              having no notifications. "Nothing here" and "we couldn't ask"
              are different facts and must never look the same. */}
          {error && (
            <InlineError
              className="mx-1 mt-2"
              message="We couldn’t load your notifications."
              onRetry={reload}
            />
          )}
          {!error && !loading && visible.length === 0 && (
            <p className="px-4 py-10 text-center text-[13px] font-medium text-[var(--text-muted)]">
              {t("shell.noNotifications")}
            </p>
          )}
          {visible.map((n) => (
            <article
              key={n.id}
              className={cn(
                "group relative mb-1.5 flex gap-3 rounded-2xl border p-3 transition-colors",
                n.read
                  ? "border-transparent"
                  : "border-[var(--border-subtle)] bg-[var(--surface-card)]/60",
              )}
            >
              <span
                className={cn(
                  "grid h-9 w-9 shrink-0 place-items-center rounded-xl",
                  n.read
                    ? "bg-[var(--surface-sunken)] text-[var(--text-faint)]"
                    : "bg-[var(--brand-soft)] text-[var(--brand)]",
                )}
              >
                <Icon name={n.icon} size={15} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline gap-2">
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate text-[13px]",
                      n.read
                        ? "font-semibold text-[var(--text-muted)]"
                        : "font-bold text-[var(--text-heading)]",
                    )}
                  >
                    {n.title}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] text-[var(--text-faint)]">
                    {n.time}
                  </span>
                </p>
                <p className="mt-0.5 truncate text-[12px] font-medium text-[var(--text-muted)]">
                  {n.body}
                </p>
                <div className="mt-1.5 flex gap-3 opacity-0 transition-opacity group-hover:opacity-100">
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => markRead(n.id)}
                      className="text-[11px] font-bold text-[var(--brand)] hover:underline"
                    >
                      {t("shell.markRead")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => clear(n.id)}
                    className="text-[11px] font-bold text-danger hover:underline"
                  >
                    {t("shell.clear")}
                  </button>
                </div>
              </div>
              {!n.read && (
                <span className="absolute end-3 top-3 h-2 w-2 rounded-full bg-danger shadow-[0_0_6px_rgba(224,68,68,.7)]" />
              )}
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
