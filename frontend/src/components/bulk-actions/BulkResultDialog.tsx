"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { StatusIcon, statusColor } from "@/components/feedback/StatusIcon";
import type { BulkOutcome } from "@/lib/api/bulk-actions";

/**
 * End of a bulk update: three counters (updated / kept the same / failed), the
 * first few problems, and the full report one click away. Same scrim, card and
 * button shapes as the order importer's dialog so it reads as the same thing.
 * Failures are listed first — a success tells the operator nothing new.
 */
export function BulkResultDialog({
  open,
  updated,
  unchanged,
  failed,
  skuRows,
  outcomes,
  onDownload,
  onAnother,
  onGoProducts,
}: {
  open: boolean;
  updated: number;
  unchanged: number;
  failed: number;
  /** Total SKU rows actually changed across the file. */
  skuRows: number;
  outcomes: BulkOutcome[];
  onDownload: () => void;
  onAnother: () => void;
  onGoProducts: () => void;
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

  // Nothing updated and something failed is a FAILURE, not a green tick.
  const tone =
    updated === 0 && failed > 0
      ? "error"
      : failed > 0
        ? "warning"
        : "success";
  const color = statusColor(tone);
  const preview = outcomes.filter((o) => o.status === "failed").slice(0, 3);

  return createPortal(
    <div
      className="cs-popup-scrim fixed inset-0 z-[130] grid place-items-center p-5"
      style={{ background: "var(--scrim)" }}
      role="alertdialog"
      aria-modal="true"
      aria-label={t("bulk.doneTitle")}
    >
      <div className="cs-popup cs-glass w-full max-w-lg rounded-[var(--radius-xl)] p-6">
        <div className="flex justify-center">
          <StatusIcon type={tone} size={60} />
        </div>
        <h2 className="mt-4 text-center text-[18px] font-[800] tracking-tight text-[var(--text-heading)]">
          {t("bulk.doneTitle")}
        </h2>
        <p className="mx-auto mt-2 max-w-sm text-center text-[13.5px] leading-relaxed text-[var(--text-muted)]">
          {updated === 0 && unchanged === 0
            ? t("bulk.nothingDone")
            : t("bulk.doneBody", { updated, unchanged, failed })}
        </p>
        {skuRows > 0 && (
          <p className="mt-1 text-center text-[12px] font-semibold text-[var(--text-muted)]">
            {t("bulk.skuRows", { n: skuRows.toLocaleString() })}
          </p>
        )}

        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <Counter label={t("bulk.updated")} value={updated} tone="success" />
          <Counter label={t("bulk.unchanged")} value={unchanged} tone="neutral" />
          <Counter
            label={t("bulk.failed")}
            value={failed}
            tone={failed > 0 ? "warning" : "neutral"}
          />
        </div>

        {preview.length > 0 && (
          <div className="mt-4">
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
              {t("bulk.latest")}
            </p>
            <ul className="space-y-1.5">
              {preview.map((o) => (
                <li
                  key={o.row}
                  className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-sunken)]/60 px-2.5 py-2"
                >
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-warning" />
                  <p className="min-w-0 flex-1 text-[12px] text-[var(--text-body)]">
                    <span className="font-semibold tabular-nums text-[var(--text-faint)]">
                      #{o.row}
                    </span>{" "}
                    {o.message}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onDownload}
            className="h-10 min-w-[8rem] rounded-full px-5 text-[13px] font-bold text-white outline-none transition-all hover:brightness-110"
            style={{
              background: color,
              boxShadow: `0 8px 22px color-mix(in srgb, ${color} 35%, transparent)`,
            }}
          >
            {t("bulk.downloadReport")}
          </button>
          <button
            type="button"
            onClick={onAnother}
            className="h-10 min-w-[8rem] rounded-full border border-[var(--border)] bg-[var(--surface-card)]/70 px-5 text-[13px] font-bold text-[var(--text-body)] transition-colors hover:text-[var(--brand)]"
          >
            {t("bulk.another")}
          </button>
          <button
            type="button"
            onClick={onGoProducts}
            className="h-10 min-w-[8rem] rounded-full px-5 text-[13px] font-bold text-[var(--text-muted)] transition-colors hover:text-[var(--text-body)]"
          >
            {t("bulk.goProducts")}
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
