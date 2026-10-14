"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import {
  answerPopup,
  closePopup,
  CONFIRM_KEY,
  dismissToast,
  pauseToast,
  resumeToast,
  subscribeNotify,
  type NotifyType,
  type PopupAction,
  type PopupItem,
  type ToastItem,
  type ToastPosition,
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
 *
 * NOTHING IN THIS FILE IS MEANT TO BE EDITED PER FEATURE. A screen that needs
 * different feedback passes different OPTIONS (`position`, `duration`, `title`,
 * `action`) to `notify` / `popup`. If a requirement cannot be expressed as an
 * option, the option belongs in `lib/notify.ts` — not a second toast component.
 */
const TITLE: Record<NotifyType, string> = {
  error: "Something went wrong",
  success: "Done",
  info: "Heads up",
  warning: "Careful",
};

/**
 * Every corner is rendered, always — four empty, pointer-transparent columns
 * cost nothing and mean a toast never waits a frame for its container to
 * mount. Bottom corners stack in reverse so the NEWEST notice is the one
 * nearest the screen edge, matching the top corners' reading order.
 */
const POSITIONS: ToastPosition[] = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
];

const STACK_CLASS: Record<ToastPosition, string> = {
  "top-left": "top-0 left-0 items-start flex-col",
  "top-right": "top-0 right-0 items-end flex-col",
  "bottom-left": "bottom-0 left-0 items-start flex-col-reverse",
  "bottom-right": "bottom-0 right-0 items-end flex-col-reverse",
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
      {POSITIONS.map((position) => (
        <ToastStack
          key={position}
          position={position}
          toasts={toasts.filter((t) => t.position === position)}
        />
      ))}
      {popup && <PopupDialog item={popup} />}
    </>,
    document.body,
  );
}

/* ── Toasts ───────────────────────────────────────────────────────────── */

function ToastStack({
  position,
  toasts,
}: {
  position: ToastPosition;
  toasts: ToastItem[];
}) {
  return (
    <div
      // `pointer-events-none` on the stack, re-enabled per toast: the empty
      // column around the toasts must never swallow clicks on the page beneath.
      className={cn(
        "pointer-events-none fixed z-[120] flex w-full max-w-[min(100vw,26rem)] gap-2 p-4 sm:p-6",
        STACK_CLASS[position],
      )}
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
  const fromLeft = toast.position.endsWith("left");

  return (
    <div
      className={cn(
        "cs-toast cs-glass pointer-events-auto relative flex w-full items-start gap-3 overflow-hidden rounded-[var(--radius-lg)] p-3.5 pe-4",
        fromLeft ? "cs-toast--from-left" : "cs-toast--from-right",
        toast.leaving && "cs-toast--leaving",
      )}
      role={toast.type === "error" ? "alert" : "status"}
      aria-live={toast.type === "error" ? "assertive" : "polite"}
      // Reading a notice must not race its own countdown.
      onMouseEnter={() => pauseToast(toast.id)}
      onMouseLeave={() => resumeToast(toast.id)}
      // A keyboard user tabbing to the dismiss button gets the same reprieve.
      onFocus={() => pauseToast(toast.id)}
      onBlur={() => resumeToast(toast.id)}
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

      {toast.duration > 0 && !toast.leaving && (
        // Keyed on `createdAt` so a COALESCED repeat restarts the bar without
        // remounting the card (which would replay the slide-in). The animation
        // is a `scaleX` on the compositor — no layout, no paint, no timer in
        // JS keeping a width in state at 60fps.
        <span
          key={toast.createdAt}
          className="cs-toast-bar"
          style={{
            background: color,
            animationDuration: `${toast.duration}ms`,
          }}
          aria-hidden
        />
      )}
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
      if (e.key === "Escape") closePopup(null);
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
      className={cn(
        "cs-popup-scrim fixed inset-0 z-[130] grid place-items-center p-5",
        item.leaving && "cs-popup-scrim--leaving",
      )}
      style={{ background: "var(--scrim)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closePopup(null);
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={item.title ?? TITLE[item.type]}
        className={cn(
          "cs-popup cs-glass w-full max-w-sm rounded-[var(--radius-xl)] p-6 text-center",
          item.leaving && "cs-popup--leaving",
        )}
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

        {/*
          Two shapes, one dialog. `actions` (2–3 buttons, each resolving its own
          key) supersedes confirm/cancel when present — see PopupAction. The
          row WRAPS and each button keeps a minimum width, because three labels
          in Arabic overflow a 24rem dialog on a phone and a clipped "Create
          another" is a button nobody presses.
        */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          {item.actions?.length ? (
            item.actions.slice(0, 3).map((action, i) => (
              <ActionButton
                key={action.key}
                action={action}
                color={color}
                // The first button is the recommended next step and takes focus,
                // so Enter does the obvious thing without a reach for the mouse.
                buttonRef={i === 0 ? confirmRef : undefined}
              />
            ))
          ) : (
            <>
              {item.showCancel && (
                <button
                  type="button"
                  onClick={() => closePopup(null)}
                  className="h-10 rounded-full border border-[var(--border)] bg-[var(--surface-card)]/70 px-5 text-[13px] font-bold text-[var(--text-body)] transition-colors hover:text-[var(--brand)]"
                >
                  {item.cancelText ?? "Cancel"}
                </button>
              )}
              <button
                ref={confirmRef}
                type="button"
                onClick={() => closePopup(CONFIRM_KEY)}
                className="h-10 rounded-full px-6 text-[13px] font-bold text-white outline-none transition-all hover:brightness-110 focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                style={{
                  background: color,
                  boxShadow: `0 8px 22px color-mix(in srgb, ${color} 35%, transparent)`,
                }}
              >
                {item.confirmText ?? "OK"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * One button of a multi-choice popup.
 *
 * `keepOpen` settles the promise WITHOUT dismissing — the "Download the report"
 * case, where closing the summary the report is about would be exactly wrong.
 */
function ActionButton({
  action,
  color,
  buttonRef,
}: {
  action: PopupAction;
  color: string;
  buttonRef?: React.RefObject<HTMLButtonElement | null>;
}) {
  const variant = action.variant ?? "primary";
  // A tone is a solid, explicitly-coloured button (red = destructive, amber = cautious).
  const toneColor =
    action.tone === "danger"
      ? statusColor("error")
      : action.tone === "warning"
        ? statusColor("warning")
        : action.tone === "primary"
          ? "var(--brand)"
          : null;
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={() =>
        action.keepOpen ? answerPopup(action.key) : closePopup(action.key)
      }
      className={cn(
        "h-10 min-w-[7rem] rounded-full px-5 text-[13px] font-bold outline-none transition-all focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
        (toneColor || variant === "primary") && "text-white hover:brightness-110",
        variant === "outline" &&
          "border border-[var(--border)] bg-[var(--surface-card)]/70 text-[var(--text-body)] hover:text-[var(--brand)]",
        variant === "ghost" &&
          "text-[var(--text-muted)] hover:text-[var(--text-body)]",
      )}
      style={
        toneColor || variant === "primary"
          ? {
              background: toneColor ?? color,
              boxShadow: `0 8px 22px color-mix(in srgb, ${toneColor ?? color} 35%, transparent)`,
            }
          : undefined
      }
    >
      {action.label}
    </button>
  );
}
