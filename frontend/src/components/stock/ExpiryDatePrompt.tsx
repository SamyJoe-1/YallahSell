"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { useI18n } from "@/lib/i18n";
import { GraphQLError } from "@/lib/graphql";

/** One SKU whose stock is going UP — the units that need an expiry. */
export interface ExpiryRow {
  /** Stable key the caller maps back to its own row (usually the SKU id). */
  key: string;
  skuCode: string;
  qty: number;
  /** Overrides the default "{qty} pcs of {skuCode}" label (bulk sheet rows only know the target stock). */
  label?: string;
}

/** `extensions.details.rule` of the server's "perishable increase without a date" refusal. */
export const EXPIRY_RULE = "perishable.expiry_required";

/**
 * Bulk-action row outcomes carry only a message (no rule) — the one place the
 * server copy is still matched. Mirrors PERISHABLE_DATE_REQUIRED (perishable.service.ts).
 */
const BULK_ROW_MESSAGE_PREFIX = "This product is perishable";

/** True when the server refused an increase because no expiry was sent. */
export function isExpiryRequired(e: unknown): boolean {
  return (
    e instanceof GraphQLError &&
    e.code === "VALIDATION_ERROR" &&
    typeof e.details === "object" &&
    e.details !== null &&
    (e.details as { rule?: unknown }).rule === EXPIRY_RULE
  );
}

/** Same refusal, as reported on one bulk-action sheet row. */
export function isExpiryRequiredRow(message: string | null | undefined): boolean {
  return (message ?? "").startsWith(BULK_ROW_MESSAGE_PREFIX);
}

/** `datetime-local` value for "now", in the browser's local time. */
export function localNow(): string {
  const d = new Date();
  d.setSeconds(0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16).replace("T", " ");
}

/** The app's flatpickr date+time field, with a label and an error line. */
export function ExpiryField({
  label,
  value,
  onChange,
  error,
  min,
  ariaLabel,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  min: string;
  ariaLabel?: string;
}): React.JSX.Element {
  return (
    <div className="flex w-full min-w-0 flex-col gap-1">
      {label && <span className="text-sm font-medium text-[var(--text)]">{label}</span>}
      <DatePicker
        mode="datetime"
        value={value || undefined}
        min={min}
        placeholder="Pick expiry date & time"
        onChange={(v) => onChange(v ?? "")}
        aria-label={ariaLabel ?? label}
      />
      {error && <span className="text-xs text-[var(--danger)]">{error}</span>}
    </div>
  );
}

/** Validate one `datetime-local` value; returns the ISO string or an error key. */
export function parseFutureLocal(v: string): { iso: string } | { error: "per.dateRequired" | "per.dateFuture" } {
  if (!v) return { error: "per.dateRequired" };
  const t = new Date(v.replace(" ", "T")).getTime();
  if (Number.isNaN(t)) return { error: "per.dateRequired" };
  if (t <= Date.now()) return { error: "per.dateFuture" };
  return { iso: new Date(t).toISOString() };
}

type Mode = "perRow" | "applyAll";
interface Ask {
  rows: ExpiryRow[];
  mode: Mode;
}

/**
 * Promise-based expiry prompt. `ask(rows)` opens the dialog and resolves with
 * `{ [key]: ISO date }`, or `null` when the person cancels (or the caller
 * unmounts). `askAll(rows)` is the bulk shape: one date for every row, with
 * optional per-row overrides. Render `element` once in the caller.
 */
export function useExpiryPrompt(): {
  ask: (rows: ExpiryRow[]) => Promise<Record<string, string> | null>;
  askAll: (rows: ExpiryRow[]) => Promise<Record<string, string> | null>;
  element: React.ReactElement;
} {
  const [current, setCurrent] = React.useState<Ask | null>(null);
  /** Remounts the dialog per ask, so no typed date leaks into the next one. */
  const [askId, setAskId] = React.useState(0);
  const resolver = React.useRef<((v: Record<string, string> | null) => void) | null>(null);

  // Unmount: settle the pending promise so the caller's `finally` still runs.
  React.useEffect(
    () => () => {
      resolver.current?.(null);
      resolver.current = null;
    },
    [],
  );

  const open = React.useCallback((rows: ExpiryRow[], mode: Mode) => {
    resolver.current?.(null);
    setCurrent({ rows, mode });
    setAskId((n) => n + 1);
    return new Promise<Record<string, string> | null>((resolve) => {
      resolver.current = resolve;
    });
  }, []);
  const ask = React.useCallback((rows: ExpiryRow[]) => open(rows, "perRow"), [open]);
  const askAll = React.useCallback((rows: ExpiryRow[]) => open(rows, "applyAll"), [open]);

  const finish = (v: Record<string, string> | null): void => {
    resolver.current?.(v);
    resolver.current = null;
    setCurrent(null);
  };

  return {
    ask,
    askAll,
    element: (
      <ExpiryDatePrompt
        key={askId}
        rows={current?.rows ?? null}
        applyAll={current?.mode === "applyAll"}
        onCancel={() => finish(null)}
        onConfirm={finish}
      />
    ),
  };
}

export function ExpiryDatePrompt({
  rows,
  applyAll = false,
  onCancel,
  onConfirm,
}: {
  rows: ExpiryRow[] | null;
  /** One shared date (required) + optional per-row overrides. */
  applyAll?: boolean;
  onCancel: () => void;
  onConfirm: (dates: Record<string, string>) => void;
}) {
  const { t } = useI18n();
  const [all, setAll] = React.useState("");
  const [allError, setAllError] = React.useState<string | undefined>();
  const [values, setValues] = React.useState<Record<string, string>>({});
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [min] = React.useState(localNow);

  const submit = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!rows) return;
    const out: Record<string, string> = {};
    const errs: Record<string, string> = {};
    let shared: string | undefined;
    if (applyAll) {
      const p = parseFutureLocal(all);
      if ("error" in p) {
        setAllError(t(p.error));
        return;
      }
      setAllError(undefined);
      shared = p.iso;
    }
    for (const r of rows) {
      const raw = values[r.key] ?? "";
      if (applyAll && !raw) {
        out[r.key] = shared as string;
        continue;
      }
      const p = parseFutureLocal(raw);
      if ("error" in p) errs[r.key] = t(p.error);
      else out[r.key] = p.iso;
    }
    setErrors(errs);
    if (Object.keys(errs).length === 0) onConfirm(out);
  };

  return (
    <Modal
      open={rows !== null}
      onClose={onCancel}
      size="sm"
      title={t("per.promptTitle")}
      description={applyAll ? t("per.promptBulkHint") : t("per.promptHint")}
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onCancel}>
            {t("per.cancel")}
          </Button>
          <Button size="sm" type="submit" form="expiry-prompt-form">
            {t("per.save")}
          </Button>
        </>
      }
    >
      <form id="expiry-prompt-form" onSubmit={submit} noValidate className="flex flex-col gap-3">
        {applyAll && (
          <ExpiryField
            min={min}
            label={t("per.promptApplyAll", { n: rows?.length ?? 0 })}
            value={all}
            onChange={setAll}
            error={allError}
          />
        )}
        {applyAll && <p className="text-xs text-[var(--text-muted)]">{t("per.promptOverrides")}</p>}
        <div className={applyAll ? "flex max-h-72 flex-col gap-3 overflow-y-auto pe-1" : "flex flex-col gap-3"}>
          {rows?.map((r) => (
            <ExpiryField
              key={r.key}
              min={min}
              label={r.label ?? t("per.promptRow", { qty: r.qty, sku: r.skuCode })}
              value={values[r.key] ?? ""}
              onChange={(val) => setValues((v) => ({ ...v, [r.key]: val }))}
              error={errors[r.key]}
            />
          ))}
        </div>
      </form>
    </Modal>
  );
}

/**
 * Run a stock write; if the server refuses it for a missing expiry (perishable
 * product, stock going up), ask for the dates of `rows` and run it once more.
 * Resolves `null` when the person cancels. Decreases and non-perishable
 * products never reach the prompt: the server only refuses increases on a
 * perishable product, so the first call simply succeeds.
 */
export async function withExpiry<T>(
  ask: (rows: ExpiryRow[]) => Promise<Record<string, string> | null>,
  rows: ExpiryRow[],
  run: (dates: Record<string, string> | undefined) => Promise<T>,
): Promise<T | null> {
  try {
    return await run(undefined);
  } catch (e) {
    if (!isExpiryRequired(e) || rows.length === 0) throw e;
    const dates = await ask(rows);
    if (!dates) return null;
    return run(dates);
  }
}
