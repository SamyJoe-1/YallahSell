"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { CircleAlert } from "lucide-react";

/**
 * Red "!" on a WFD order whose last move to DIP failed. Hover = the reason
 * (title); click = the same, pinned, for touch screens. Renders nothing when
 * there is no failure — the server only sends one to `orders.failedShipping.view`.
 */
export function ShipFailMark({
  message,
  at,
  source,
}: {
  message: string | null | undefined;
  at?: string | null;
  source?: string | null;
}) {
  const [pos, setPos] = React.useState<{ top: number; left: number } | null>(null);

  React.useEffect(() => {
    if (!pos) return;
    const close = (): void => setPos(null);
    window.addEventListener("click", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [pos]);

  if (!message) return null;
  const meta = [at ? new Date(at).toLocaleString() : null, source].filter(Boolean).join(" · ");

  return (
    <>
      <button
        type="button"
        title={meta ? `${message}\n${meta}` : message}
        aria-label={message}
        onClick={(e) => {
          e.stopPropagation();
          const r = e.currentTarget.getBoundingClientRect();
          const left = Math.max(8, Math.min(r.left, window.innerWidth - 296));
          setPos((p) => (p ? null : { top: r.bottom + 4, left }));
        }}
        className="inline-flex shrink-0 cursor-pointer rounded-full text-danger"
      >
        <CircleAlert className="h-4 w-4" aria-hidden />
      </button>
      {pos &&
        createPortal(
          <div
            role="tooltip"
            style={{ position: "fixed", top: pos.top, left: pos.left, zIndex: 9999 }}
            onClick={(e) => e.stopPropagation()}
            className="w-72 break-words rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-3 text-start text-xs shadow-2xl"
          >
            <p className="font-medium text-danger">{message}</p>
            {meta && <p className="mt-1 text-[var(--text-muted)]">{meta}</p>}
          </div>,
          document.body,
        )}
    </>
  );
}
