"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import {
  closePopup,
  dismissToast,
  subscribeNotify,
  type NotifyType,
  type PopupItem,
  type ToastItem,
} from "@/lib/notify";
import { StatusIcon, statusColor } from "./StatusIcon";

/**
 * Renders the feedback bus. Mounted ONCE, at the root layout, so a toast fired
 * from anywhere — including code that runs while a page tree is unmounting —
 * still has somewhere to appear.
 *
 * Portalled to <body>: a toast must not inherit the transform, overflow or
 * stacking context of whatever component happened to trigger it. That is the
 * classic reason "the toast didn't show" — it showed, clipped inside a
 * scrolling panel, behind the sidebar.
 */
const TITLE: Record<NotifyType, string> = {
  error: "Something went wrong",
  success: "Done",
  info: "Heads up",
  warning: "Careful",
};

export function NotifyHost() {
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  const [popup, setPopup] = React.useState<PopupItem | null>(null);
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
    return subscribeNotify((s) => {
      setToasts(s.toasts);
      setPopup(s.popup);
    });
  }, []);

  if (!mounted) return null;
  return createPortal(
    <>
      <ToastStack toasts={toasts} />
      {popup && <PopupDialog item={popup} />}
    </>,
    document.body,
  );
}

/* ── Toasts ───────────────────────────────────────────────────────────── */

function ToastStack({ toasts }: { toasts: ToastItem[] }) {
  return (
    <div
      // `pointer-events-none` on the stack, re-enabled per toast: the empty
      // column above the toasts must never swallow clicks on the page beneath.
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[120] flex flex-col items-center gap-2 p-4 sm:items-end sm:p-6"
      role="region"
      aria-label="Notifications"
    >
      {toasts.map((t) => (
        <ToastCard key={t.id} toast={t} />
      ))}
    </div>
  );
}

function ToastCard({ toast }: { toast: ToastItem }) {
  const color = statusColor(toast.type);
  return (
    <div
      className={cn(
        "cs-toast cs-glass pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-[var(--radius-lg)] p-3.5 pe-4",
      )}
      style={{ borderInlineStartColor: color, borderInlineStartWidth: 3 }}
      role={toast.type === "error" ? "alert" : "status"}
      aria-live={toast.type === "error" ? "assertive" : "polite"}
    >
      <StatusIcon type={toast.type} size={36} />

      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-[13.5px] font-bold text-[var(--text-heading)]">
          {toast.title ?? TITLE[toast.type]}
          {toast.count > 1 && (
            <span
              className="rounded-full px-1.5 py-0.5 text-[10.5px] font-extrabold leading-none"
              style={{
                background: `color-mix(in srgb, ${color} 18%, transparent)`,
                color,
              }}
              title={`${toast.count} identical notices`}
            >
              ×{toast.count}
            </span>
          )}
        </p>
        <p className="mt-0.5 break-words text-[13px] leading-relaxed text-[var(--text-muted)]">
          {toast.message}
        </p>

        {toast.reference && (
          <p className="mt-1 font-mono text-[10.5px] text-[var(--text-faint)]">
            ref {toast.reference}
          </p>
        )}

        {toast.action && (
          <button
            type="button"
            onClick={() => {
              toast.action?.onClick();
              dismissToast(toast.id);
            }}
            className="mt-2 text-[12.5px] font-bold text-[var(--brand)] underline-offset-2 hover:underline"
          >
            {toast.action.label}
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={() => dismissToast(toast.id)}
        aria-label="Dismiss"
        className="-me-1 -mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full text-[var(--text-faint)] transition-colors hover:bg-[var(--surface-sunken)] hover:text-[var(--text-body)]"
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

/* ── Popup ────────────────────────────────────────────────────────────── */

function PopupDialog({ item }: { item: PopupItem }) {
  const confirmRef = React.useRef<HTMLButtonElement>(null);
  const color = statusColor(item.type);

  React.useEffect(() => {
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePopup(false);
      // Escape resolves false — for a confirm that means "don't do it", which
      // is the only safe default for a dialog that might be destructive.
    };
    document.addEventListener("keydown", onKey);
    // Freeze background scroll while a modal owns the screen.
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, []);

  return (
    <div
      className="cs-popup-scrim fixed inset-0 z-[130] grid place-items-center p-5"
      style={{ background: "var(--scrim)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closePopup(false);
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={item.title ?? TITLE[item.type]}
        className="cs-popup cs-glass w-full max-w-sm rounded-[var(--radius-xl)] p-6 text-center"
      >
        <div className="flex justify-center">
          <StatusIcon type={item.type} size={64} />
        </div>

        <h2 className="mt-4 text-[18px] font-[800] tracking-tight text-[var(--text-heading)]">
          {item.title ?? TITLE[item.type]}
        </h2>
        <p className="mx-auto mt-2 max-w-xs text-[13.5px] leading-relaxed text-[var(--text-muted)]">
          {item.message}
        </p>

        {item.reference && (
          <p className="mt-2 font-mono text-[10.5px] text-[var(--text-faint)]">
            ref {item.reference}
          </p>
        )}

        <div className="mt-6 flex items-center justify-center gap-2.5">
          {item.showCancel && (
            <button
              type="button"
              onClick={() => closePopup(false)}
              className="h-10 rounded-full border border-[var(--border)] bg-[var(--surface-card)]/70 px-5 text-[13px] font-bold text-[var(--text-body)] transition-colors hover:text-[var(--brand)]"
            >
              {item.cancelText ?? "Cancel"}
            </button>
          )}
          <button
            ref={confirmRef}
            type="button"
            onClick={() => closePopup(true)}
            className="h-10 rounded-full px-6 text-[13px] font-bold text-white outline-none transition-all hover:brightness-110 focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            style={{
              background: color,
              boxShadow: `0 8px 22px color-mix(in srgb, ${color} 35%, transparent)`,
            }}
          >
            {item.confirmText ?? "OK"}
          </button>
        </div>
      </div>
    </div>
  );
}
