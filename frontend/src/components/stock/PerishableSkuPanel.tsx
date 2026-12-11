"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { notify, popup } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { resetPerishable, setSkuExpiredStock } from "@/lib/api/perishable";
import { SplitBatchesDialog } from "@/components/stock/SplitBatchesDialog";

/** Mirrors SkuExpiredStockInput: whole number 0..100,000,000. */
const MAX_EXPIRED = 100_000_000;

/**
 * Stock Management row: the SKU's expired count. Editable inline (Enter or
 * blur commits) as a compare-and-swap on the value this row last showed.
 */
export function ExpiredStockInline({
  skuId,
  value,
  canEdit,
}: {
  skuId: string;
  value: number;
  canEdit: boolean;
}) {
  const { t } = useI18n();
  const [expected, setExpected] = React.useState(value);
  const [draft, setDraft] = React.useState(String(value));
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  /** Enter then blur must not send the same edit twice (the 2nd would fail the CAS). */
  const inFlight = React.useRef(false);

  // A reloaded row (another edit, the expiry job) resets the baseline.
  const [seen, setSeen] = React.useState(value);
  if (seen !== value) {
    setSeen(value);
    setExpected(value);
    setDraft(String(value));
  }

  const commit = async (): Promise<void> => {
    if (inFlight.current || draft === String(expected)) return;
    const n = Number(draft);
    if (draft === "" || !Number.isInteger(n) || n < 0 || n > MAX_EXPIRED) {
      setError(t("per.expiredInvalid"));
      return;
    }
    setError(null);
    inFlight.current = true;
    setSaving(true);
    try {
      const r = await setSkuExpiredStock({ skuId, value: n, expectedValue: expected });
      setExpected(r.expiredStock);
      setDraft(String(r.expiredStock));
      notify.success(t("per.expiredSaved"));
    } catch (err) {
      setError(friendlyMessage(err).message);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  if (!canEdit) {
    return (
      <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
        {t("per.expired")}: {expected}
      </span>
    );
  }
  return (
    <span className="inline-flex flex-col items-end gap-0.5">
      <label className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
        {t("per.expired")}
        <input
          type="number"
          min={0}
          max={MAX_EXPIRED}
          step={1}
          value={draft}
          disabled={saving}
          aria-label={t("per.expiredEdit")}
          aria-invalid={error ? true : undefined}
          title={error ?? undefined}
          className={`h-6 w-16 rounded border bg-[var(--surface)] px-1 text-end text-[11px] tabular-nums ${
            error ? "border-danger" : "border-[var(--border)]"
          }`}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void commit()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void commit();
            } else if (e.key === "Escape") {
              setDraft(String(expected));
              setError(null);
            }
          }}
        />
      </label>
      {error && (
        <span role="alert" className="max-w-[12rem] text-end text-[10.5px] text-danger">
          {error}
        </span>
      )}
    </span>
  );
}

/** Stock Management ▸ Edit (perishable products only): "Reset expiry" and "Split into batches". */
export function PerishableSkuActions({
  productId,
  skuId,
  skuCode,
  stock,
  onChanged,
}: {
  productId: number;
  skuId: string;
  skuCode: string;
  stock: number;
  /** After reset / split (the list re-reads). */
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const [resetting, setResetting] = React.useState(false);
  const [splitOpen, setSplitOpen] = React.useState(false);

  const reset = async (): Promise<void> => {
    const ok = await popup.confirm({
      type: "warning",
      title: t("per.resetTitle", { sku: skuCode }),
      message: t("per.resetBody"),
      confirmText: t("per.reset"),
      cancelText: t("per.cancel"),
      showCancel: true,
    });
    if (!ok) return;
    setResetting(true);
    try {
      await resetPerishable(productId, skuId);
      notify.success(t("per.resetDone"));
      onChanged();
    } catch (err) {
      notify.error(friendlyMessage(err).message);
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
      <Button size="sm" variant="outline" loading={resetting} onClick={() => void reset()}>
        {t("per.reset")}
      </Button>
      <Button size="sm" variant="outline" onClick={() => setSplitOpen(true)}>
        {t("per.split")}
      </Button>
      <SplitBatchesDialog
        open={splitOpen}
        productId={productId}
        skuId={skuId}
        skuCode={skuCode}
        stock={stock}
        onClose={() => setSplitOpen(false)}
        onDone={onChanged}
      />
    </div>
  );
}
