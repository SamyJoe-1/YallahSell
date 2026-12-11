"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { splitPerishable } from "@/lib/api/perishable";
import { localNow, parseFutureLocal } from "@/components/stock/ExpiryDatePrompt";

interface Part {
  id: number;
  qty: string;
  date: string;
}

/** Mirrors PerishableSplitInput: 1..200 parts, qty 1..100,000,000, date > now, Σ qty ≤ stock. */
const MAX_PARTS = 200;
const MAX_QTY = 100_000_000;

/**
 * Split a SKU's current stock into dated batches. Units left unassigned stay
 * undated. The sum rule is checked here AND by the server (stock may have moved).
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
  const [parts, setParts] = React.useState<Part[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [min, setMin] = React.useState("");

  React.useEffect(() => {
    if (open) {
      setParts([{ id: nextId.current++, qty: "", date: "" }]);
      setError(null);
      setMin(localNow());
    }
  }, [open]);

  const sum = parts.reduce((a, p) => a + (Math.floor(Number(p.qty)) || 0), 0);
  const over = sum > stock;

  const update = (id: number, patch: Partial<Part>): void =>
    setParts((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const out: Array<{ qty: number; expiresAt: string }> = [];
    for (const p of parts) {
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
      await splitPerishable({ productId, skuId, parts: out });
      notify.success(t("per.splitDone"));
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
      title={t("per.splitTitle", { sku: skuCode })}
      description={t("per.splitBody", { stock })}
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
            {t("per.cancel")}
          </Button>
          <Button size="sm" type="submit" form="split-batches-form" loading={busy} disabled={over}>
            {t("per.save")}
          </Button>
        </>
      }
    >
      <form id="split-batches-form" onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-3">
        {parts.map((p, i) => (
          <div key={p.id} className="flex items-end gap-2">
            <Input
              className="w-28"
              type="number"
              min={1}
              max={stock}
              step={1}
              required
              label={i === 0 ? t("per.splitQty") : undefined}
              aria-label={t("per.splitQty")}
              value={p.qty}
              onChange={(e) => update(p.id, { qty: e.target.value })}
            />
            <div className="flex-1">
              <Input
                type="datetime-local"
                required
                min={min}
                dir="ltr"
                label={i === 0 ? t("per.splitDate") : undefined}
                aria-label={t("per.splitDate")}
                value={p.date}
                onChange={(e) => update(p.id, { date: e.target.value })}
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label={t("per.splitRemove")}
              disabled={parts.length === 1}
              onClick={() => setParts((ps) => ps.filter((x) => x.id !== p.id))}
            >
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </div>
        ))}
        <div className="flex items-center justify-between gap-2 text-xs">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={parts.length >= MAX_PARTS}
            onClick={() => setParts((ps) => [...ps, { id: nextId.current++, qty: "", date: "" }])}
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
