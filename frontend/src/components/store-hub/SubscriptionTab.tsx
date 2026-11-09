"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal, Spinner } from "@/components/ui/Modal";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { fetchStoreBilling, setStorePlan, type StoreBilling } from "@/lib/api/landing";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { Panel } from "./hub-ui";

const usd = (v: string): string => `$${Number(v).toFixed(2)}`;

/**
 * 105 — staff dialog: pick this merchant's plan. Opened from the Stores table's
 * "Subscription" action and from the merchant's Subscription tab (staff only).
 */
export function PlanDialog({
  merchantId,
  storeName,
  open,
  onClose,
  onSaved,
}: {
  merchantId: string;
  storeName?: string;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [cur, setCur] = React.useState<StoreBilling | null>(null);
  const [plan, setPlan] = React.useState<"per_order" | "monthly">("per_order");
  const [amount, setAmount] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setCur(null);
    fetchStoreBilling(merchantId)
      .then((b) => {
        setCur(b);
        // There is no "No plan": a store without one runs on Per order at 0.01.
        setPlan(b.plan === "monthly" ? "monthly" : "per_order");
        setAmount(b.plan === "default" ? "0.01" : b.amount);
      })
      .catch((e) => notify.error(friendlyMessage(e).message));
  }, [open, merchantId]);

  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      await setStorePlan(merchantId, plan, amount);
      notify.success(plan === "monthly" ? "Plan saved — the first month was charged now." : "Plan saved.");
      onSaved();
      onClose();
    } catch (e) {
      notify.error(friendlyMessage(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="sm"
      title={`Subscription${storeName ? ` — ${storeName}` : ""}`}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={save} disabled={busy || !cur || !(Number(amount) > 0)}>
            Save plan
          </Button>
        </div>
      }
    >
      {!cur ? (
        <div className="grid place-items-center py-8">
          <Spinner />
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-[var(--radius-md)] border border-[var(--color-primary)] bg-[var(--surface-muted)] p-3">
            <p className="text-sm font-medium">{plan === "monthly" ? "Monthly" : "Per order"}</p>
            <p className="text-xs text-[var(--text-muted)]">
              {plan === "monthly"
                ? "Fixed amount every 30 days, unlimited orders. First charge is now."
                : "10 free a day, then the price below for each extra order."}
            </p>
          </div>
          <Input
            label={plan === "monthly" ? "Monthly price (USD)" : "Price per extra order (USD)"}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
            placeholder="0.01"
          />
          <button
            type="button"
            className="text-xs font-medium underline"
            onClick={() => {
              setPlan(plan === "monthly" ? "per_order" : "monthly");
              setAmount(plan === "monthly" ? "0.01" : "");
            }}
          >
            {plan === "monthly" ? "Switch to per order" : "Switch to monthly"}
          </button>
        </div>
      )}
    </Modal>
  );
}

/** 105 — My Store → Subscription: plan, today's free orders, fee history. */
export function SubscriptionTab({ merchantId }: { merchantId?: string }) {
  const me = useDashboardUser();
  const isStaff = (me?.permissions ?? []).includes("landing-pages.review");
  const [b, setB] = React.useState<StoreBilling | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [edit, setEdit] = React.useState(false);
  const [rk, setRk] = React.useState(0);

  React.useEffect(() => {
    let alive = true;
    fetchStoreBilling(merchantId)
      .then((x) => alive && setB(x))
      .catch((e) => alive && setError(friendlyMessage(e).message));
    return () => {
      alive = false;
    };
  }, [merchantId, rk]);

  if (error) return <p className="text-sm text-danger">{error}</p>;
  if (!b) {
    return (
      <div className="grid place-items-center py-16">
        <Spinner />
      </div>
    );
  }

  const planName = b.plan === "monthly" ? "Monthly" : "Per order";
  const planLine =
    b.plan === "monthly"
      ? `${usd(b.amount)} every 30 days — unlimited orders.`
      : `${b.freePerDay} free orders a day, then ${usd(b.rate)} per extra order.`;
  const pct = Math.min(100, Math.round((b.todayFree / b.freePerDay) * 100));
  const over = Math.max(0, b.todayOrders - b.freePerDay);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <Panel
          title="Your plan"
          action={
            isStaff && merchantId ? (
              <Button size="sm" variant="ghost" onClick={() => setEdit(true)}>
                Change
              </Button>
            ) : undefined
          }
        >
          <p className="text-xl font-semibold">{planName}</p>
          <p className="mt-1 text-sm text-[var(--text-muted)]">{planLine}</p>
          {b.nextChargeAt ? (
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              Next charge: {new Date(b.nextChargeAt).toLocaleDateString()}
            </p>
          ) : null}
        </Panel>
        <Panel title="Today's orders" hint="Cairo day — free orders reset at midnight">
          <p className="text-xl font-semibold tabular-nums">
            {b.todayOrders} <span className="text-sm font-normal text-[var(--text-muted)]">orders</span>
          </p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]">
            <div className="h-full rounded-full bg-[var(--color-primary)]" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {Math.min(b.todayOrders, b.freePerDay)} of {b.freePerDay} free used
            {over > 0 && b.plan !== "monthly" ? ` · ${over} billable` : ""}
          </p>
        </Panel>
        <Panel title="Fees charged">
          <p className="text-xl font-semibold tabular-nums">{usd(b.monthFees)}</p>
          <p className="text-xs text-[var(--text-muted)]">last 30 days · {usd(b.totalFees)} all time</p>
        </Panel>
      </div>

      <Panel title="History" hint="Order fees are charged in bulk every hour">
        {b.charges.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--text-muted)]">No fees charged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-start text-xs text-[var(--text-muted)]">
                  <th className="py-2 pe-3 text-start font-medium">Date</th>
                  <th className="py-2 pe-3 text-start font-medium">Type</th>
                  <th className="py-2 pe-3 text-start font-medium">Details</th>
                  <th className="py-2 text-end font-medium">Amount</th>
                </tr>
              </thead>
              <tbody>
                {b.charges.map((c) => (
                  <tr key={c.id} className="border-t border-[var(--border)] align-top">
                    <td className="whitespace-nowrap py-2 pe-3 text-xs">{new Date(c.createdAt).toLocaleString()}</td>
                    <td className="py-2 pe-3">{c.kind === "monthly" ? "Monthly plan" : "Order fees"}</td>
                    <td className="py-2 pe-3 text-xs text-[var(--text-muted)]">{c.note}</td>
                    <td className="whitespace-nowrap py-2 text-end tabular-nums">-{usd(c.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {merchantId ? (
        <PlanDialog
          merchantId={merchantId}
          open={edit}
          onClose={() => setEdit(false)}
          onSaved={() => setRk((k) => k + 1)}
        />
      ) : null}
    </div>
  );
}
