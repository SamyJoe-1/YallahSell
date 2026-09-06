"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { StatusIcon, statusColor } from "@/components/feedback/StatusIcon";
import type { ImportOutcome } from "@/lib/api/order-intake";

/**
 * The end of an import.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ WHY THIS IS NOT `popup.choose`
 * ═════════════════════════════════════════════════════════════════════════════
 * `popup.choose` is the shared multi-button alert and it is what the CREATE
 * form uses — its body is a string, which is the right contract for a store
 * that is deliberately framework-free and callable from code that is already
 * unmounting.
 *
 * This dialog needs to render a LIST of rows with per-row tone. Pushing React
 * nodes through the notify store to get that would put rendering concerns into
 * the one module that has none, for a single caller. So the store keeps its
 * contract and this screen brings its own body — reusing the same scrim, the
 * same card, the same `StatusIcon` and the same button shapes, so it reads as
 * the same component to the person looking at it.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ THREE ROWS, THEN THE REPORT
 * ═════════════════════════════════════════════════════════════════════════════
 * A dialog listing 158 skipped orders is a dialog nobody reads and cannot
 * scroll on a phone. Three is enough to answer "did it work, and roughly why
 * not" — and SKIPS ARE SHOWN FIRST, because a successful row tells the operator
 * nothing they did not already expect. Everything else is in the workbook,
 * one button away.
 */
export function ImportResultDialog({
  open,
  created,
  skipped,
  outcomes,
  downloading,
  onDownload,
  onImportAnother,
  onGoToOrders,
}: {
  open: boolean;
  created: number;
  skipped: number;
  /** Every outcome of the whole file, in sheet order. */
  outcomes: ImportOutcome[];
  downloading: boolean;
  onDownload: () => void;
  onImportAnother: () => void;
  onGoToOrders: () => void;
}) {
  const { t } = useI18n();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  React.useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  if (!mounted || !open) return null;

  // Nothing imported is a FAILURE to report, not a success with a zero in it.
  // A green tick over "0 created" is the kind of screen that gets a file
  // uploaded three more times before anyone reads the number.
  const tone = created === 0 ? "error" : skipped > 0 ? "warning" : "success";
  const color = statusColor(tone);

  const preview = [
    ...outcomes.filter((o) => !o.ok),
    ...outcomes.filter((o) => o.ok),
  ].slice(0, 3);

  return createPortal(
    <div
      className="cs-popup-scrim fixed inset-0 z-[130] grid place-items-center p-5"
      style={{ background: "var(--scrim)" }}
      role="alertdialog"
      aria-modal="true"
      aria-label={t("intake.doneTitle")}
    >
      <div className="cs-popup cs-glass w-full max-w-lg rounded-[var(--radius-xl)] p-6">
        <div className="flex justify-center">
          <StatusIcon type={tone} size={60} />
        </div>

        <h2 className="mt-4 text-center text-[18px] font-[800] tracking-tight text-[var(--text-heading)]">
          {t("intake.doneTitle")}
        </h2>
        <p className="mx-auto mt-2 max-w-sm text-center text-[13.5px] leading-relaxed text-[var(--text-muted)]">
          {created === 0
            ? t("intake.nothingImported")
            : skipped === 0
              ? t("intake.doneAllGood", { created })
              : t("intake.doneBody", { created, skipped })}
        </p>

        {/* Two counters, sized so the eye lands on them before the prose. */}
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Counter label={t("intake.imported")} value={created} tone="success" />
          <Counter
            label={t("intake.skipped")}
            value={skipped}
            tone={skipped > 0 ? "warning" : "neutral"}
          />
        </div>

        {preview.length > 0 && (
          <div className="mt-4">
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
              {t("intake.latestResults")}
            </p>
            <ul className="space-y-1.5">
              {preview.map((o) => (
                <li
                  key={`${o.groupKey}:${o.row}`}
                  className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-sunken)]/60 px-2.5 py-2"
                >
                  <span
                    className={cn(
                      "mt-1 h-1.5 w-1.5 shrink-0 rounded-full",
                      o.ok ? "bg-success" : "bg-warning",
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-baseline gap-1.5 text-[12px] font-semibold text-[var(--text-body)]">
                      <span className="tabular-nums text-[var(--text-faint)]">
                        #{o.row}
                      </span>
                      <span className="truncate">{o.clientName || o.phone}</span>
                    </p>
                    <p className="mt-0.5 truncate text-[11.5px] text-[var(--text-muted)]">
                      {o.ok ? `#${o.orderId}` : o.message}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            {outcomes.length > preview.length && (
              <p className="mt-1.5 text-[11px] text-[var(--text-faint)]">
                {t("intake.showingLatest", {
                  n: preview.length,
                  total: outcomes.length,
                })}
              </p>
            )}
          </div>
        )}

        {/* Wraps, and each button keeps a minimum width — three labels in
            Arabic overflow a 32rem dialog on a phone, and a clipped
            "Import another file" is a button nobody presses. */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onDownload}
            disabled={downloading}
            className="h-10 min-w-[8rem] rounded-full px-5 text-[13px] font-bold text-white outline-none transition-all hover:brightness-110 disabled:opacity-60"
            style={{
              background: color,
              boxShadow: `0 8px 22px color-mix(in srgb, ${color} 35%, transparent)`,
            }}
          >
            {downloading ? "…" : t("intake.downloadReport")}
          </button>
          <button
            type="button"
            onClick={onImportAnother}
            className="h-10 min-w-[8rem] rounded-full border border-[var(--border)] bg-[var(--surface-card)]/70 px-5 text-[13px] font-bold text-[var(--text-body)] transition-colors hover:text-[var(--brand)]"
          >
            {t("intake.importAnother")}
          </button>
          <button
            type="button"
            onClick={onGoToOrders}
            className="h-10 min-w-[8rem] rounded-full px-5 text-[13px] font-bold text-[var(--text-muted)] transition-colors hover:text-[var(--text-body)]"
          >
            {t("intake.goToOrders")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Counter({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "success" | "warning" | "neutral";
}) {
  return (
    <div
      className={cn(
        "rounded-[var(--radius-md)] border px-3 py-2.5 text-center",
        tone === "success" && "border-success/30 bg-success/10",
        tone === "warning" && "border-warning/30 bg-warning/10",
        tone === "neutral" && "border-[var(--border)] bg-[var(--surface-sunken)]",
      )}
    >
      <p className="text-[22px] font-[800] leading-none tabular-nums text-[var(--text-heading)]">
        {value.toLocaleString()}
      </p>
      <p className="mt-1 text-[11px] font-semibold text-[var(--text-muted)]">
        {label}
      </p>
    </div>
  );
}
