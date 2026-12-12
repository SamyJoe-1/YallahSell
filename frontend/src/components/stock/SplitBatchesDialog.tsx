"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useI18n } from "@/lib/i18n";
import { notify, popup } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { fetchPerishableBatches, resetPerishable, splitPerishable } from "@/lib/api/perishable";
import { ExpiryField, localNow, parseFutureLocal } from "@/components/stock/ExpiryDatePrompt";

interface Part {
  id: number;
  qty: string;
  /** Flatpickr `Y-m-d H:i`; empty = undated (never expires). */
  date: string;
}

/** Mirrors PerishableSplitInput: 1..200 parts, qty 1..100,000,000, date > now, Σ qty ≤ stock. */
const MAX_PARTS = 200;
const MAX_QTY = 100_000_000;

/** ISO → flatpickr `Y-m-d H:i` in local time. */
function toLocal(iso: string): string {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16).replace("T", " ");
}

/**
 * "Expiration" for one SKU: every open batch with its expiry, plus the undated
 * remainder (no date). Edit dates, split a row into more batches, or leave a
 * row's date empty to keep it undated. Save replaces the open batches; Reset
 * drops them all (whole stock undated). Σ qty ≤ stock is checked here AND by
 * the server.
 */
export function SplitBatchesDialog({
  open,
  productId,
  skuId,
  skuCode,
  stock,
  onClose,
  onDone,
}: {
  open: boolean;
  productId: number;
  skuId: string;
  skuCode: string;
  stock: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const nextId = React.useRef(1);
  const [parts, setParts] = React.useState<Part[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [min, setMin] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    setParts(null);
    setError(null);
    setMin(localNow());
    let alive = true;
    fetchPerishableBatches(productId)
      .then((all) => {
        if (!alive) return;
        const mine = all.filter((b) => b.skuId === skuId && !b.closedAt && b.remaining > 0);
        const rows: Part[] = mine.map((b) => ({ id: nextId.current++, qty: String(b.remaining), date: toLocal(b.expiresAt) }));
        const undated = stock - mine.reduce((a, b) => a + b.remaining, 0);
        if (undated > 0) rows.push({ id: nextId.current++, qty: String(undated), date: "" });
        if (rows.length === 0) rows.push({ id: nextId.current++, qty: "", date: "" });
        setParts(rows);
      })
      .catch((e) => alive && setError(friendlyMessage(e).message));
    return () => {
      alive = false;
    };
  }, [open, productId, skuId, stock]);

  const list = parts ?? [];
  const sum = list.reduce((a, p) => a + (Math.floor(Number(p.qty)) || 0), 0);
  const over = sum > stock;

  const update = (id: number, patch: Partial<Part>): void =>
    setParts((ps) => (ps ?? []).map((p) => (p.id === id ? { ...p, ...patch } : p)));

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const out: Array<{ qty: number; expiresAt: string }> = [];
    for (const p of list) {
      if (!p.date) continue; // undated row: stays undated
      const q = Number(p.qty);
      if (!Number.isInteger(q) || q < 1 || q > MAX_QTY) {
        setError(t("per.splitQtyMin"));
        return;
      }
      const d = parseFutureLocal(p.date);
      if ("error" in d) {
        setError(t(d.error));
        return;
      }
      out.push({ qty: q, expiresAt: d.iso });
    }
    if (over) {
      setError(t("per.splitOver", { sum, stock }));
      return;
    }
    setError(null);
    setBusy(true);
    try {
      if (out.length === 0) await resetPerishable(productId, skuId);
      else await splitPerishable({ productId, skuId, parts: out });
      notify.success(t("per.splitDone"));
      onDone();
      onClose();
    } catch (err) {
      setError(friendlyMessage(err).message);
    } finally {
      setBusy(false);
    }
  };

  const reset = async (): Promise<void> => {
    const ok = await popup.confirm({
      type: "warning",
      title: t("per.resetTitle", { sku: skuCode }),
      message: t("per.resetBody"),
      confirmText: t("per.resetShort"),
      cancelText: t("per.cancel"),
      showCancel: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await resetPerishable(productId, skuId);
      notify.success(t("per.resetDone"));
      onDone();
      onClose();
    } catch (err) {
      setError(friendlyMessage(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="md"
      title={t("per.expirationTitle", { sku: skuCode })}
      description={t("per.splitBody", { stock })}
      footer={
        <>
          <Button variant="danger" size="sm" className="me-auto" onClick={() => void reset()} disabled={busy || !parts}>
            {t("per.resetShort")}
          </Button>
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
            {t("per.cancel")}
          </Button>
          <Button size="sm" type="submit" form="split-batches-form" loading={busy} disabled={over || !parts}>
            {t("per.save")}
          </Button>
        </>
      }
    >
      <form id="split-batches-form" onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-3">
        {!parts && !error && <p className="text-xs text-[var(--text-muted)]">…</p>}
        {list.map((p, i) => (
          <div key={p.id} className="grid grid-cols-[7rem_minmax(0,1fr)_auto] items-end gap-2">
            <Input
              type="number"
              placeholder="Qty"
              min={1}
              max={stock}
              step={1}
              label={i === 0 ? t("per.splitQty") : undefined}
              aria-label={t("per.splitQty")}
              value={p.qty}
              onChange={(e) => update(p.id, { qty: e.target.value })}
            />
            <ExpiryField
              min={min}
              label={i === 0 ? t("per.splitDate") : undefined}
              ariaLabel={t("per.splitDate")}
              value={p.date}
              onChange={(v) => update(p.id, { date: v })}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label={t("per.splitRemove")}
              disabled={list.length === 1}
              onClick={() => setParts((ps) => (ps ?? []).filter((x) => x.id !== p.id))}
            >
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </div>
        ))}
        {parts && <p className="text-xs text-[var(--text-muted)]">{t("per.undatedHint")}</p>}
        <div className="flex items-center justify-between gap-2 text-xs">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!parts || list.length >= MAX_PARTS}
            onClick={() => setParts((ps) => [...(ps ?? []), { id: nextId.current++, qty: "", date: "" }])}
          >
            <Plus className="size-4" aria-hidden />
            {t("per.splitAdd")}
          </Button>
          <span className={over ? "font-semibold text-danger" : "text-[var(--text-muted)]"}>
            {sum} / {stock}
          </span>
        </div>
        {(error || over) && (
          <p role="alert" className="text-xs text-danger">
            {error ?? t("per.splitOver", { sum, stock })}
          </p>
        )}
      </form>
    </Modal>
  );
}
