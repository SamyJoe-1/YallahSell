"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { CountryFlag } from "@/lib/flag";
import { useI18n } from "@/lib/i18n";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  fetchProductTraderDues,
  saveProductTraderDues,
  type ProductTraderDues,
} from "@/lib/api/trader-wallet";

/** Same limits as the server: above zero, 10 digits, 2 decimals. */
const AMOUNT_RE = /^(?!0+(\.0+)?$)\d{1,10}(\.\d{1,2})?$/;

type Draft = Record<number, { amount: string; currencyCode: string }>;

const draftOf = (d: ProductTraderDues): Draft =>
  Object.fromEntries(
    d.rows.map((r) => [
      r.countryId,
      { amount: r.amount ?? "", currencyCode: r.currencyCode },
    ]),
  );

/** "≈ $2.67" next to the amount, at today's rate. Display only. */
function usd(amount: string, rate: string | undefined): string | null {
  const n = Number(amount) / Number(rate);
  return AMOUNT_RE.test(amount.trim()) && Number.isFinite(n) ? `≈ $${n.toFixed(2)}` : null;
}

/**
 * Due Trader (140): what the product's trader earns on every piece sold, one
 * row per COUNTRY. Every SKU the product has in that country pays the same.
 */
export function DueTraderDialog({
  open,
  onClose,
  productId,
  productTitle,
}: {
  open: boolean;
  onClose: () => void;
  productId: number | null;
  productTitle?: string | null;
}) {
  const { locale } = useI18n();
  const [data, setData] = React.useState<ProductTraderDues | null>(null);
  const [draft, setDraft] = React.useState<Draft>({});
  const [traderId, setTraderId] = React.useState<number | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open || productId == null) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      setData(null);
      setLoadError(null);
    });
    fetchProductTraderDues(productId)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setDraft(draftOf(d));
        setTraderId(d.traderId);
      })
      .catch((e: unknown) => !cancelled && setLoadError(friendlyMessage(e).message));
    return () => {
      cancelled = true;
    };
  }, [open, productId]);

  const rates = React.useMemo(
    () => new Map(data?.currencies.map((c) => [c.code, c.rate])),
    [data],
  );
  const initial = React.useMemo(() => (data ? draftOf(data) : {}), [data]);
  const changed = (data?.rows ?? []).filter((r) => {
    const now = draft[r.countryId];
    const was = initial[r.countryId];
    if (!now || !was) return false;
    const amount = now.amount.trim();
    // A currency picked on an empty row stores nothing.
    return amount !== was.amount || (amount !== "" && now.currencyCode !== was.currencyCode);
  });
  const invalid = (id: number): boolean => {
    const a = draft[id]?.amount.trim() ?? "";
    return a !== "" && !AMOUNT_RE.test(a);
  };
  const mustChoose = (data?.traders.length ?? 0) > 1 && traderId === null;
  const hasError = mustChoose || (data?.rows ?? []).some((r) => invalid(r.countryId));
  // A trader picked while no amount is set stores nothing.
  const traderChanged =
    data != null &&
    traderId !== data.traderId &&
    data.rows.some((r) => draft[r.countryId]?.amount.trim());

  const set = (id: number, patch: Partial<Draft[number]>): void =>
    setDraft((d) => ({ ...d, [id]: { ...d[id], ...patch } }));

  async function save(): Promise<void> {
    if (productId == null) return;
    setBusy(true);
    try {
      await saveProductTraderDues(
        productId,
        traderId,
        changed.map((r) => ({
          countryId: r.countryId,
          amount: draft[r.countryId].amount.trim() || null,
          currencyCode: draft[r.countryId].currencyCode,
        })),
      );
      notify.success("Due amounts saved.");
      onClose();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      loading={!data && !loadError}
      size="md"
      title="Due Trader"
      description={productTitle ?? undefined}
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Close
          </Button>
          <Button
            onClick={() => void save()}
            loading={busy}
            disabled={(changed.length === 0 && !traderChanged) || hasError}
          >
            Save
          </Button>
        </div>
      }
    >
      {loadError ? (
        <p className="text-sm text-danger">{loadError}</p>
      ) : data ? (
        <div className="space-y-3 text-sm">
          {data.traders.length === 0 ? (
            <p className="rounded-[var(--radius-md)] bg-[var(--color-warning)]/10 p-2.5 text-[var(--text-heading)]">
              No trader is linked to this product, so nothing will be paid until you link one.
            </p>
          ) : (
            <p className="text-[var(--text-muted)]">
              Paid to{" "}
              {data.traders.length === 1 ? (
                <span className="font-semibold text-[var(--text-heading)]">
                  {data.traders[0].name}
                </span>
              ) : (
                <select
                  value={traderId ?? ""}
                  aria-label="Trader who is paid"
                  aria-invalid={mustChoose}
                  onChange={(e) => setTraderId(Number(e.target.value))}
                  className={cn(
                    "h-8 rounded-[var(--radius-md)] border bg-[var(--surface)] px-2 font-semibold text-[var(--text-heading)] outline-none focus:ring-2 focus:ring-[var(--ring)]/30",
                    mustChoose ? "border-danger" : "border-[var(--border)]",
                  )}
                >
                  <option value="" disabled>
                    Choose a trader
                  </option>
                  {data.traders.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              )}{" "}
              for every piece sold, once its order is delivered and paid.
            </p>
          )}

          {data.rows.length === 0 ? (
            <p className="text-[var(--text-muted)]">This product has no SKUs in any country yet.</p>
          ) : (
            <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)]">
              {data.rows.map((r) => {
                const d = draft[r.countryId];
                if (!d) return null;
                const name = locale === "ar" ? r.nameAr : r.nameEn;
                const bad = invalid(r.countryId);
                return (
                  <li
                    key={r.countryId}
                    className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5"
                  >
                    <span className="flex min-w-[8rem] flex-1 items-center gap-2 font-medium text-[var(--text-heading)]">
                      <CountryFlag code={r.countryCode} />
                      {name}
                    </span>
                    <span className="w-[4.5rem] text-end text-xs tabular-nums text-[var(--text-faint)]">
                      {usd(d.amount, rates.get(d.currencyCode))}
                    </span>
                    <div>
                      <div
                        className={cn(
                          "flex h-9 w-[13rem] items-stretch overflow-hidden rounded-[var(--radius-md)] border bg-[var(--surface)] focus-within:ring-2 focus-within:ring-[var(--ring)]/30",
                          bad ? "border-danger" : "border-[var(--border)]",
                        )}
                      >
                        <input
                          inputMode="decimal"
                          value={d.amount}
                          placeholder="Due amount"
                          aria-label={`Due amount for ${name}`}
                          aria-invalid={bad}
                          onChange={(e) => set(r.countryId, { amount: e.target.value })}
                          className="h-full w-full min-w-0 bg-transparent px-2 tabular-nums outline-none"
                        />
                        <select
                          value={d.currencyCode}
                          aria-label={`Currency for ${name}`}
                          onChange={(e) => set(r.countryId, { currencyCode: e.target.value })}
                          className="h-full border-s border-[var(--border)] bg-[var(--surface-muted)] px-1.5 text-xs font-medium outline-none"
                        >
                          {data.currencies.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.code}
                            </option>
                          ))}
                        </select>
                      </div>
                      {bad && (
                        <p className="mt-0.5 text-xs text-danger">
                          Above zero, up to 2 decimals
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-xs text-[var(--text-faint)]">
            Leave a country empty to pay nothing there. A change applies to orders paid from now on.
          </p>
        </div>
      ) : null}
    </Modal>
  );
}
