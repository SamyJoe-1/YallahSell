"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n, type MessageKey, type Translate } from "@/lib/i18n";
import { InlineError } from "@/components/feedback/Fallbacks";
import { Icon, type IconName } from "./icons";
import {
  dismissNotification,
  fetchNotificationSettings,
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
  saveNotificationPrefs,
  subscribeToNotifications,
  type NotificationItem,
  type NotificationSettings,
  type NotificationType,
} from "@/lib/api/notifications";

/**
 * The notification panel.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE PANEL DOES NOT DECIDE WHAT YOU MAY SEE
 * ─────────────────────────────────────────────────────────────────────────────
 * There is no permission check anywhere in this file, and there must not be.
 * The feed query returns only what the viewer's permissions allow, and the
 * settings gear renders exactly the `available` list the API hands back. A
 * client-side filter would be a second, weaker copy of the access rule that
 * drifts from the real one — and the version that drifts is always the one
 * showing something it shouldn't.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE FEED IS NOT FETCHED UNTIL THE PANEL OPENS
 * ─────────────────────────────────────────────────────────────────────────────
 * Only the unread COUNT loads with the shell — one small query for a badge. The
 * page of rows behind it is fetched on first open, because on the overwhelming
 * majority of page loads nobody opens the bell, and paying for a feed page on
 * every navigation across the whole dashboard is real load for a panel nobody
 * looked at.
 */

type Tab = "all" | "order" | "product" | "system";

/**
 * Tabs map to SECTION PREFIXES, which is how the backend filters. `product`
 * covers `sku.*` too — a low-stock alert is a product concern to the person
 * reading it, whatever table it came from — so that one tab sends no section
 * filter and narrows client-side over the page it already has.
 */
const TABS: Array<{ key: Tab; labelKey: MessageKey; sections: string[] }> = [
  { key: "all", labelKey: "notif.all", sections: [] },
  { key: "order", labelKey: "notif.orders", sections: ["order"] },
  { key: "product", labelKey: "notif.products", sections: ["product", "sku"] },
  { key: "system", labelKey: "notif.system", sections: ["system", "security", "banner", "collection", "user"] },
];

/** Icon per type. Falls back rather than throwing on a type shipped later. */
const ICONS: Record<string, IconName> = {
  "product.created": "products",
  // Stock alerts get the warning glyph, not the products one: the reader is
  // being asked to ACT, and it must not look like the "a product was created"
  // row directly above it.
  "sku.stock_low": "alertTriangle",
  "sku.stock_critical": "alertTriangle",
  "sku.stock_out": "alertOctagon",
  "user.registered": "users",
  "user.created": "users",
  "banner.created": "store",
  "collection.created": "store",
  "order.created": "orders",
  "order.imported": "orders",
  "order.confirmed": "check",
  "order.delivered": "delivery",
  "security.new_device": "lock",
  "system.announcement": "bell",
};

/** Severity tint. Only stock-out and security earn the danger treatment. */
function toneOf(type: string): "danger" | "warn" | "normal" {
  if (type === "sku.stock_out" || type === "security.new_device") return "danger";
  if (type === "sku.stock_critical" || type === "sku.stock_low") return "warn";
  return "normal";
}

/**
 * Relative age — ONE unit, localised. Computed client-side on purpose: the API
 * returns an absolute timestamp so the value cannot be stale in a cache.
 *
 * The first band is "now", not "0s", and it is 20 seconds wide. A row that just
 * arrived is genuinely zero seconds old, and a client clock a few seconds ahead
 * of the server makes `Date.now() - createdAt` negative — both used to render a
 * literal "0s" that then sat frozen (see the heartbeat in the panel). "now"
 * absorbs both. Everything past 20s counts in a single unit: s → m → h → d → mo.
 */
function relAge(iso: string, t: Translate): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 20) return t("notif.time.now");
  if (s < 60) return t("notif.time.seconds", { n: Math.floor(s) });
  if (s < 3600) return t("notif.time.minutes", { n: Math.floor(s / 60) });
  if (s < 86400) return t("notif.time.hours", { n: Math.floor(s / 3600) });
  if (s < 2_592_000) return t("notif.time.days", { n: Math.floor(s / 86400) });
  return t("notif.time.months", { n: Math.floor(s / 2_592_000) });
}

export function useNotifications() {
  const [items, setItems] = React.useState<NotificationItem[]>([]);
  const [unread, setUnread] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<Error | null>(null);
  const [cursor, setCursor] = React.useState<string | null>(null);
  const [live, setLive] = React.useState(false);
  /**
   * STATE, not a ref.
   *
   * It is returned from this hook and therefore read during render, which a ref
   * may not be. It also has to be a ref for the live-stream callback below,
   * whose closure is created once — so it is BOTH: the state drives render, the
   * ref is what the long-lived subscription reads.
   */
  const [loadedOnce, setLoadedOnce] = React.useState(false);
  const loadedOnceRef = React.useRef(false);

  const load = React.useCallback(
    async (opts?: { append?: boolean }) => {
      setLoading(true);
      setError(null);
      try {
        const page = await fetchNotifications({
          limit: 20,
          cursor: opts?.append ? cursor : null,
        });
        setItems((prev) =>
          opts?.append ? [...prev, ...page.items] : page.items,
        );
        setCursor(page.nextCursor);
        loadedOnceRef.current = true;
        setLoadedOnce(true);
      } catch (e) {
        setError(e as Error);
      } finally {
        setLoading(false);
      }
    },
    [cursor],
  );

  const refreshCount = React.useCallback(async () => {
    try {
      setUnread(await fetchUnreadCount());
    } catch {
      // A failed count must not surface as an error state — the bell simply
      // keeps its last value. There is nothing the user can do about it and
      // nothing worth interrupting them for.
    }
  }, []);

  // The badge, and only the badge, loads with the shell.
  //
  // The fetch is awaited inside an inner function and the result is dropped if
  // the shell unmounted first: a count that arrives after the user navigated
  // away has nowhere to go, and setting it would be a state write on a dead
  // tree.
  React.useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const n = await fetchUnreadCount();
        if (!cancelled) setUnread(n);
      } catch {
        // See refreshCount.
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  // The live stream. One subscription for the whole dashboard, opened once.
  React.useEffect(() => {
    return subscribeToNotifications(
      (n) => {
        setUnread((u) => u + 1);
        // Prepend only if the feed is already on screen. Building a list the
        // user has never opened would grow unboundedly in memory over a long
        // session for a panel that may never be looked at.
        if (!loadedOnceRef.current) return;
        setItems((prev) =>
          prev.some((p) => p.id === n.id)
            ? prev
            : [
                {
                  id: n.id,
                  type: n.type,
                  title: n.title,
                  body: n.body,
                  data: n.data ? JSON.stringify(n.data) : null,
                  entityType: n.entityType,
                  entityId: n.entityId,
                  itemCount: n.itemCount,
                  actorLabel: n.actorLabel,
                  createdAt: n.createdAt,
                  read: false,
                },
                ...prev,
              ],
        );
      },
      setLive,
    );
  }, []);

  return {
    items,
    unread,
    loading,
    error,
    live,
    hasMore: cursor !== null,
    loadedOnce,
    load,
    loadMore: () => void load({ append: true }),
    reload: () => void load(),
    markRead: (id: string) => {
      // Optimistic. Marking one read must not wait on a round-trip, and must
      // not fail visibly if that round-trip is what is broken — the server is
      // authoritative on the next open either way.
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      setUnread((u) => Math.max(0, u - 1));
      void markNotificationRead(id).catch(() => undefined);
    },
    readAll: () => {
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnread(0);
      void markAllNotificationsRead().catch(() => undefined);
    },
    clear: (id: string) => {
      setItems((prev) => prev.filter((n) => n.id !== id));
      void dismissNotification(id).catch(() => undefined);
      void refreshCount();
    },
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
  const [tab, setTab] = React.useState<Tab>("all");
  const [showSettings, setShowSettings] = React.useState(false);
  const {
    items,
    markRead,
    readAll,
    clear,
    error,
    loading,
    live,
    hasMore,
    load,
    loadMore,
    reload,
    loadedOnce,
  } = notifications;

  // Fetch on first open — see the file docblock.
  React.useEffect(() => {
    if (open && !loadedOnce) void load();
  }, [open, loadedOnce, load]);

  // Heartbeat. `relAge` is computed at render, so without a periodic re-render
  // an open panel freezes every row at the age it had on open — the "it always
  // says the same thing" bug. Runs ONLY while open (a closed panel's timestamps
  // are not on screen) and at 15s, which is fine-grained enough to move a row
  // off "now" shortly after it crosses 20s and cheap for a list this small.
  const [, tick] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    if (!open) return;
    const id = setInterval(tick, 15_000);
    return () => clearInterval(id);
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Escape closes the settings sheet first, then the panel. Collapsing both
      // at once loses the user's place for a keystroke that means "back".
      if (showSettings) setShowSettings(false);
      else onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose, showSettings]);

  const sections = TABS.find((x) => x.key === tab)?.sections ?? [];
  const visible =
    sections.length === 0
      ? items
      : items.filter((n) => sections.includes(n.type.split(".")[0]));

  return (
    <>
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
        {showSettings ? (
          <NotificationSettingsSheet onBack={() => setShowSettings(false)} />
        ) : (
          <>
            <header className="flex items-center gap-1.5 px-5 pb-3 pt-5">
              <h2 className="min-w-0 flex-1 truncate font-display text-[17px] font-bold text-[var(--text-heading)]">
                {t("shell.notifications")}
              </h2>

              {/* The gear. Sits beside the title, as asked — the settings for a
                  surface belong on that surface, not in a global settings page
                  three clicks away. */}
              <button
                type="button"
                onClick={() => setShowSettings(true)}
                aria-label={t("notif.settings")}
                title={t("notif.settings")}
                className="grid h-8 w-8 place-items-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-sunken)] hover:text-[var(--text-heading)]"
              >
                <Icon name="settings" size={15} />
              </button>

              <button
                type="button"
                onClick={readAll}
                className="rounded-full px-2.5 py-1 text-[11.5px] font-bold text-[var(--brand)] transition-colors hover:bg-[var(--brand-soft)]"
              >
                {t("shell.readAll")}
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

            {/* Connection state. Shown only when DEGRADED: a permanent "Live"
                badge is decoration, but silence during a reconnect is the panel
                lying about being up to date. */}
            {!live && loadedOnce && (
              <p className="mx-5 mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-faint)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--text-faint)]" />
                {t("notif.offline")}
              </p>
            )}

            <div className="mx-5 mb-3 flex gap-1 rounded-full bg-[var(--surface-sunken)]/80 p-1">
              {TABS.map((tb) => {
                const sel = tb.key === tab;
                const count =
                  tb.sections.length === 0
                    ? items.filter((n) => !n.read).length
                    : items.filter(
                        (n) =>
                          !n.read && tb.sections.includes(n.type.split(".")[0]),
                      ).length;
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

            <div className="cs-scroll-thin min-h-0 flex-1 overflow-y-auto px-3 pb-5">
              {/* "Nothing here" and "we couldn't ask" are different facts and
                  must never look the same. */}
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

              {visible.map((n) => {
                const tone = toneOf(n.type);
                return (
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
                          : tone === "danger"
                            ? "bg-danger/10 text-danger"
                            : tone === "warn"
                              ? "bg-[var(--warn-soft,var(--brand-soft))] text-[var(--warn,var(--brand))]"
                              : "bg-[var(--brand-soft)] text-[var(--brand)]",
                      )}
                    >
                      <Icon name={ICONS[n.type] ?? "settings"} size={15} />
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
                          {relAge(n.createdAt, t)}
                        </span>
                      </p>
                      <p className="mt-0.5 truncate text-[12px] font-medium text-[var(--text-muted)]">
                        {n.body}
                      </p>
                      {/* A collapsed bulk operation says so. One import of 900
                          orders is ONE row, and without this count it would
                          read as one order. */}
                      {n.itemCount > 1 && (
                        <span className="mt-1 inline-block rounded-full bg-[var(--surface-sunken)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--text-muted)]">
                          ×{n.itemCount}
                        </span>
                      )}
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
                      <span className="absolute end-3 top-2 h-2 w-2 rounded-full bg-danger shadow-[0_0_6px_rgba(224,68,68,.7)]" />
                    )}
                  </article>
                );
              })}

              {hasMore && !error && (
                <button
                  type="button"
                  onClick={loadMore}
                  disabled={loading}
                  className="mx-auto mt-2 block rounded-full px-4 py-1.5 text-[12px] font-bold text-[var(--brand)] transition-colors hover:bg-[var(--brand-soft)] disabled:opacity-50"
                >
                  {t("notif.loadMore")}
                </button>
              )}
            </div>
          </>
        )}
      </section>
    </>
  );
}

/**
 * The gear's sheet.
 *
 * Renders ONLY `available` — the types this viewer can actually receive, as
 * decided by the API from their permissions. That is the whole answer to "an
 * agent must not see the users toggles": the rows are not hidden by CSS or
 * filtered by a role check here, they are absent from the response.
 */
function NotificationSettingsSheet({ onBack }: { onBack: () => void }) {
  const { t } = useI18n();
  const [settings, setSettings] = React.useState<NotificationSettings | null>(null);
  const [error, setError] = React.useState<Error | null>(null);
  const [saving, setSaving] = React.useState(false);

  const loadSettings = React.useCallback(async () => {
    try {
      const next = await fetchNotificationSettings();
      setSettings(next);
      // Cleared on SUCCESS rather than optimistically on entry: clearing first
      // blanks a visible error for the duration of the retry, so a second
      // failure looks like the error appearing out of nowhere.
      setError(null);
    } catch (e) {
      setError(e as Error);
    }
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const next = await fetchNotificationSettings();
        if (!cancelled) setSettings(next);
      } catch (e) {
        if (!cancelled) setError(e as Error);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  const toggle = (type: NotificationType) => {
    if (!settings) return;
    const muted = settings.muted.includes(type)
      ? settings.muted.filter((m) => m !== type)
      : [...settings.muted, type];
    // Optimistic, then reconciled with what the server actually stored — it
    // drops anything the viewer is not eligible for, so the response is the
    // truth and this local guess is only there to keep the switch instant.
    setSettings({ ...settings, muted });
    setSaving(true);
    void saveNotificationPrefs(muted)
      .then(setSettings)
      .catch(() => void loadSettings())
      .finally(() => setSaving(false));
  };

  return (
    <>
      <header className="flex items-center gap-2 px-5 pb-3 pt-5">
        <button
          type="button"
          onClick={onBack}
          aria-label={t("notif.back")}
          className="grid h-8 w-8 place-items-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-sunken)]"
        >
          {/* Mirrored in RTL — the same `rtl:-scale-x-100` the navbar and
              sidebar use for directional glyphs. A back arrow that points the
              wrong way in Arabic reads as "forward". */}
          <Icon
            name="arrowLeft"
            size={15}
            strokeWidth={2.25}
            className="rtl:-scale-x-100"
          />
        </button>
        <h2 className="min-w-0 flex-1 truncate font-display text-[17px] font-bold text-[var(--text-heading)]">
          {t("notif.settings")}
        </h2>
      </header>

      <div className="cs-scroll-thin min-h-0 flex-1 overflow-y-auto px-5 pb-5">
        <p className="mb-4 text-[12px] font-medium leading-relaxed text-[var(--text-muted)]">
          {t("notif.settingsHint")}
        </p>

        {error && (
          <InlineError
            message="We couldn’t load your settings."
            onRetry={() => void loadSettings()}
          />
        )}

        {settings && settings.available.length === 0 && (
          <p className="px-2 py-8 text-center text-[13px] font-medium text-[var(--text-muted)]">
            {t("notif.settingsEmpty")}
          </p>
        )}

        {settings?.available.map((type) => {
          const on = !settings.muted.includes(type);
          return (
            <label
              key={type}
              className="mb-1 flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-[var(--surface-sunken)]/60"
            >
              <span className="min-w-0 flex-1 text-[13px] font-semibold text-[var(--text-heading)]">
                {/* Falls back to the raw type rather than rendering blank when a
                    newly shipped type has no translation yet. An untranslated
                    label is ugly; an empty row is broken. */}
                {t(`notif.type.${type}` as MessageKey) || type}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                disabled={saving}
                onClick={() => toggle(type)}
                className={cn(
                  "relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-60",
                  on ? "bg-[var(--brand)]" : "bg-[var(--surface-sunken)]",
                )}
              >
                <span
                  className={cn(
                    "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all",
                    on ? "start-[18px]" : "start-0.5",
                  )}
                />
              </button>
            </label>
          );
        })}
      </div>
    </>
  );
}
