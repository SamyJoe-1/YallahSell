"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { HoldLine } from "@/components/invoices/HoldLine";
import { PayInvoiceModal } from "@/components/invoices/PayInvoiceModal";
import {
  fetchMyWithdrawable,
  formatAmount,
  type MyInvoice,
} from "@/lib/api/invoices";

/**
 * 052 — the merchant's "Withdraw" control on his own wallet.
 *
 * Shown ONLY when his balance is positive (the platform owes him). It draws its
 * figure from `myWithdrawable`, which returns null at zero or in debt — so this
 * whole strip disappears the moment there is nothing to draw. If a request is
 * already awaiting review it shows that instead of the button (one open request
 * per merchant, server-enforced). A hold by staff (143) gets its own line; when
 * it covers the whole balance the line stays and the button goes.
 */
export function WithdrawBar({
  refreshKey,
  onDone,
}: {
  refreshKey: number;
  onDone: () => void;
}) {
  const [data, setData] = React.useState<MyInvoice | null>(null);
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    fetchMyWithdrawable()
      .then((d) => !cancelled && setData(d))
      .catch(() => !cancelled && setData(null));
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  if (!data) return null;

  const pending = data.openRequest;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3">
      <div className="text-sm">
        <span className="text-[var(--text-muted)]">Available to withdraw: </span>
        <span className="font-semibold tabular-nums text-[var(--text-heading)]">
          {formatAmount(data.amountSrc, data.currencyCode)}
        </span>
        {data.currencyCode !== "USD" && (
          <span className="text-[var(--text-faint)]">
            {" "}
            ({formatAmount(data.amountBase, "USD")})
          </span>
        )}
        <HoldLine data={data} />
      </div>

      {pending ? (
        <span className="text-xs font-medium text-[var(--color-warning, var(--text-muted))]">
          Withdrawal of {formatAmount(pending.amountSrc, pending.currencyCode)}{" "}
          awaiting review
        </span>
      ) : (
        Number(data.amountBase) > 0 && (
          <Button size="sm" onClick={() => setOpen(true)}>
            Withdraw
          </Button>
        )
      )}

      <PayInvoiceModal
        open={open}
        mode="withdraw"
        ctx={{
          direction: "withdrawal",
          amountSrc: data.amountSrc,
          currencyCode: data.currencyCode,
          amountBase: data.amountBase,
          blendedRate: data.blendedRate ?? null,
          minSrc: data.minSrc ?? null,
          minBase: data.minBase ?? null,
        }}
        onClose={() => setOpen(false)}
        onDone={() => {
          setOpen(false);
          onDone();
        }}
      />
    </div>
  );
}
