"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, EyeIcon, Pill } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { fieldClass } from "@/components/form/Field";
import { Icon } from "@/components/shell/icons";
import { ErrorState } from "@/components/feedback/ErrorState";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { fetchCountries, type AdminCountryRow } from "@/lib/api/admin";
import { fetchAgencyOptions, type AgencyOption } from "@/lib/api/agency";
import { toAbsolute, uploadInvoiceProof } from "@/lib/api/media";
import {
  closeAgencySubscription,
  decideSubscriptionCharge,
  fetchAgencySubscriptions,
  fetchMySubscription,
  fetchMySubscriptionHistory,
  fetchSubscriptionHistory,
  recordSubscriptionPayment,
  saveAgencySubscription,
  submitSubscriptionPayment,
  type AgencySubscription,
  type ChargeStatus,
  type SubscriptionCharge,
} from "@/lib/api/subscriptions";

const TONE: Record<ChargeStatus, "neutral" | "warning" | "success" | "danger" | "info"> = {
  due: "warning",
  submitted: "info",
  paid: "success",
  rejected: "danger",
  void: "neutral",
};

const fail = (e: unknown): void => {
  const { message, reference } = friendlyMessage(e);
  notify.error(message, { reference: reference ?? undefined });
};

const money = (v: string, cur: string): string => `${v} ${cur}`;

/**
 * Agency subscriptions (131).
 *   staff   (`subscriptions.manage`)  the table + create / edit / review / record / close
 *   agency  (`subscriptions.viewOwn`) ONE card: its plan, expiry, Pay, its history
 * Expiry is a warning only; money is received outside the platform, so Pay is a
 * claim (note + optional proof) that staff approve or reject.
 */
export default function SubscriptionsPage() {
  const user = useDashboardUser();
  const perms = user?.permissions ?? [];
  if (perms.includes("subscriptions.manage")) return <StaffView />;
  if (perms.includes("subscriptions.viewOwn")) return <AgencyView />;
  return <ErrorState code={403} />;
}

/* ═══════════════════════════ STAFF ═══════════════════════════════════════ */

function StaffView() {
  const { t } = useI18n();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = (): void => setRefreshKey((k) => k + 1);
  const [editing, setEditing] = React.useState<AgencySubscription | "new" | null>(null);
  const [review, setReview] = React.useState<AgencySubscription | null>(null);
  const [record, setRecord] = React.useState<AgencySubscription | null>(null);
  const [closing, setClosing] = React.useState<AgencySubscription | null>(null);
  const [history, setHistory] = React.useState<AgencySubscription | null>(null);

  const columns: Array<Column<AgencySubscription>> = React.useMemo(
    () => [
      {
        key: "agency",
        primary: true,
        label: "Agency",
        render: (r) => <span className="font-medium">{r.agencyLabel ?? `#${r.agencyId}`}</span>,
      },
      { key: "label", label: "Plan", render: (r) => <span>{r.label}</span> },
      {
        key: "amount",
        label: "Amount",
        render: (r) => (
          <span className="flex flex-col leading-tight tabular-nums">
            <span>{money(r.amountSrc, r.currencyCode)}</span>
            <span className="text-[11px] text-[var(--text-muted)]">${r.amountBase}</span>
          </span>
        ),
      },
      { key: "period", label: "Period", render: (r) => <Pill tone="neutral">{r.period}</Pill> },
      {
        key: "expires",
        label: "Expires",
        render: (r) => (
          <span className="flex flex-col leading-tight">
            <span className="tabular-nums">{r.expiresAt}</span>
            {r.status === "active" && (
              <span className={`text-[11px] ${r.expired ? "text-danger" : r.daysLeft <= 7 ? "text-warning" : "text-[var(--text-muted)]"}`}>
                {r.expired ? `expired ${-r.daysLeft}d ago` : r.daysLeft === 0 ? "today" : `${r.daysLeft}d left`}
              </span>
            )}
          </span>
        ),
      },
      {
        key: "status",
        label: "Status",
        render: (r) => (
          <span className="flex flex-wrap items-center gap-1">
            <Pill tone={r.status === "active" ? "success" : "neutral"}>{r.status}</Pill>
            {r.openCharge && <Pill tone={TONE[r.openCharge.status]}>{r.openCharge.status === "submitted" ? "awaiting review" : r.openCharge.status}</Pill>}
          </span>
        ),
      },
    ],
    [],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      {
        key: "status",
        label: "Status",
        kind: "select",
        options: [
          { value: "active", label: "Active" },
          { value: "closed", label: "Closed" },
        ],
      },
      { key: "expiring", label: "Expiring in 7 days", kind: "bool" },
      { key: "awaitingDecision", label: "Awaiting review", kind: "bool" },
    ],
    [],
  );

  return (
    <>
      <DataTable<AgencySubscription>
        title={t("nav.subscriptions")}
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        load={fetchAgencySubscriptions}
        showDate={false}
        refreshKey={refreshKey}
        headerActions={[
          { key: "add", label: "Add subscription", variant: "primary", onSelect: () => setEditing("new") },
        ]}
        rowActions={[
          {
            key: "review",
            label: "Review payment",
            icon: <Icon name="check" size={15} />,
            tone: "warning",
            hidden: (r) => r.openCharge?.status !== "submitted",
            onSelect: (r) => setReview(r),
          },
          {
            key: "record",
            label: "Record payment",
            icon: <Icon name="coins" size={15} />,
            tone: "success",
            hidden: (r) => r.status !== "active" || !r.openCharge,
            onSelect: (r) => setRecord(r),
          },
          { key: "history", label: "History", icon: <EyeIcon />, tone: "primary", onSelect: (r) => setHistory(r) },
          {
            key: "edit",
            label: "Edit",
            icon: <EditIcon />,
            tone: "primary",
            hidden: (r) => r.status !== "active",
            onSelect: (r) => setEditing(r),
          },
          {
            key: "close",
            label: "Close",
            icon: <Icon name="x" size={15} />,
            tone: "danger",
            hidden: (r) => r.status !== "active",
            onSelect: (r) => setClosing(r),
          },
        ]}
      />
      <SubscriptionDialog
        value={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          refresh();
        }}
      />
      <ReviewDialog
        sub={review}
        onClose={() => setReview(null)}
        onDone={() => {
          setReview(null);
          refresh();
        }}
      />
      <RecordDialog
        sub={record}
        onClose={() => setRecord(null)}
        onDone={() => {
          setRecord(null);
          refresh();
        }}
      />
      <CloseDialog
        sub={closing}
        onClose={() => setClosing(null)}
        onDone={() => {
          setClosing(null);
          refresh();
        }}
      />
      <HistoryDialog sub={history} onClose={() => setHistory(null)} staff />
    </>
  );
}

const today = (): string => new Date().toISOString().slice(0, 10);

function SubscriptionDialog({
  value,
  onClose,
  onSaved,
}: {
  value: AgencySubscription | "new" | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const open = value !== null;
  const edit = value && value !== "new" ? value : null;
  const [agencies, setAgencies] = React.useState<AgencyOption[]>([]);
  const [countries, setCountries] = React.useState<AdminCountryRow[]>([]);
  const [agencyId, setAgencyId] = React.useState("");
  const [label, setLabel] = React.useState("");
  const [period, setPeriod] = React.useState<"monthly" | "yearly" | "manual">("monthly");
  const [amount, setAmount] = React.useState("");
  const [countryId, setCountryId] = React.useState("");
  const [startsAt, setStartsAt] = React.useState(today());
  const [expiresAt, setExpiresAt] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    fetchAgencyOptions().then(setAgencies).catch(() => setAgencies([]));
    fetchCountries(new URLSearchParams({ page: "1", perPage: "200", date: "all" }))
      .then((p) => setCountries(p.rows))
      .catch(() => setCountries([]));
    setAgencyId(edit?.agencyId ?? "");
    setLabel(edit?.label ?? "");
    setPeriod(edit?.period ?? "monthly");
    setAmount(edit?.amountSrc ?? "");
    setCountryId(edit ? String(edit.countryId) : "");
    setStartsAt(edit?.startsAt ?? today());
    setExpiresAt(edit?.expiresAt ?? "");
    setBusy(false);
  }, [open, edit]);

  const save = async (): Promise<void> => {
    if (!agencyId || !label.trim() || !amount.trim() || !countryId) {
      notify.error("Fill the agency, plan name, amount and country.");
      return;
    }
    setBusy(true);
    try {
      await saveAgencySubscription({
        ...(edit ? { id: edit.id } : {}),
        agencyId,
        label: label.trim(),
        period,
        amountSrc: amount.trim(),
        countryId: Number(countryId),
        startsAt,
        expiresAt: expiresAt || null,
      });
      notify.success(edit ? "Subscription updated" : "Subscription created");
      onSaved();
    } catch (e) {
      fail(e);
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="md"
      title={edit ? "Edit subscription" : "Add subscription"}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => void save()} disabled={busy}>
            {busy && <Spinner />}
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm sm:col-span-2">
          <span className="font-medium">Agency *</span>
          <select className={fieldClass} value={agencyId} disabled={!!edit} onChange={(e) => setAgencyId(e.target.value)}>
            <option value="">Choose an agency</option>
            {agencies.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
        <Input label="Plan name *" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={120} />
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Period *</span>
          <select className={fieldClass} value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
            <option value="manual">Manual (set the expiry yourself)</option>
          </select>
        </label>
        <Input label="Amount *" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} />
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Country (currency) *</span>
          <select className={fieldClass} value={countryId} onChange={(e) => setCountryId(e.target.value)}>
            <option value="">Choose a country</option>
            {countries.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.currencyCode}
              </option>
            ))}
          </select>
        </label>
        <Input label="Starts *" type="date" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
        <Input
          label={period === "manual" ? "Expires *" : "Expires (default: one period)"}
          type="date"
          value={expiresAt}
          onChange={(e) => setExpiresAt(e.target.value)}
        />
      </div>
      <p className="mt-3 text-xs text-[var(--text-muted)]">
        The currency and exchange rate come from the country and are frozen with the subscription.
        Money is received outside the platform; nothing touches a wallet.
      </p>
    </Modal>
  );
}

function ReviewDialog({ sub, onClose, onDone }: { sub: AgencySubscription | null; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = React.useState("");
  const [newExpiry, setNewExpiry] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const c = sub?.openCharge ?? null;
  React.useEffect(() => {
    setNote("");
    setNewExpiry("");
    setBusy(false);
  }, [sub]);
  const decide = async (approve: boolean): Promise<void> => {
    if (!c) return;
    if (!approve && !note.trim()) {
      notify.error("Say why the payment is rejected.");
      return;
    }
    if (approve && sub?.period === "manual" && !newExpiry) {
      notify.error("Set the new expiry date.");
      return;
    }
    setBusy(true);
    try {
      await decideSubscriptionCharge({ chargeId: c.id, approve, note: note.trim() || null, newExpiresAt: newExpiry || null });
      notify.success(approve ? "Payment approved" : "Payment rejected");
      onDone();
    } catch (e) {
      fail(e);
      setBusy(false);
    }
  };
  return (
    <Modal
      open={sub !== null}
      onClose={onClose}
      busy={busy}
      title="Review payment"
      description={sub ? `${sub.agencyLabel ?? `#${sub.agencyId}`} · ${sub.label}` : undefined}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button size="sm" variant="danger" onClick={() => void decide(false)} disabled={busy}>
            Reject
          </Button>
          <Button size="sm" onClick={() => void decide(true)} disabled={busy}>
            {busy && <Spinner />}
            Approve
          </Button>
        </>
      }
    >
      {c && sub && (
        <div className="flex flex-col gap-3 text-sm">
          <div className="rounded-[var(--radius-md)] bg-[var(--surface-muted)] p-3">
            <div className="font-semibold tabular-nums">{money(c.amountSrc, c.currencyCode)} (${c.amountBase})</div>
            <div className="text-xs text-[var(--text-muted)]">
              Period {c.periodFrom} → {c.periodTo}
            </div>
            {c.payNote && <p className="mt-2">&ldquo;{c.payNote}&rdquo;</p>}
            {c.proofPath && (
              <a className="mt-2 inline-block text-primary-600 underline" href={toAbsolute(c.proofPath)} target="_blank" rel="noopener noreferrer">
                View proof
              </a>
            )}
          </div>
          {sub.period === "manual" && <Input label="New expiry date *" type="date" value={newExpiry} onChange={(e) => setNewExpiry(e.target.value)} />}
          <Input label="Note (required to reject)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        </div>
      )}
    </Modal>
  );
}

function RecordDialog({ sub, onClose, onDone }: { sub: AgencySubscription | null; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = React.useState("");
  const [newExpiry, setNewExpiry] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    setNote("");
    setNewExpiry("");
    setBusy(false);
  }, [sub]);
  const go = async (): Promise<void> => {
    if (!sub) return;
    if (sub.period === "manual" && !newExpiry) {
      notify.error("Set the new expiry date.");
      return;
    }
    setBusy(true);
    try {
      await recordSubscriptionPayment(sub.id, note.trim() || null, newExpiry || null);
      notify.success("Payment recorded");
      onDone();
    } catch (e) {
      fail(e);
      setBusy(false);
    }
  };
  return (
    <Modal
      open={sub !== null}
      onClose={onClose}
      busy={busy}
      size="sm"
      title="Record payment"
      description="A payment you received outside the claim flow. The expiry moves forward."
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => void go()} disabled={busy}>
            {busy && <Spinner />}
            Record
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {sub?.period === "manual" && <Input label="New expiry date *" type="date" value={newExpiry} onChange={(e) => setNewExpiry(e.target.value)} />}
        <Input label="Note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </div>
    </Modal>
  );
}

function CloseDialog({ sub, onClose, onDone }: { sub: AgencySubscription | null; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    setNote("");
    setBusy(false);
  }, [sub]);
  const go = async (): Promise<void> => {
    if (!sub) return;
    setBusy(true);
    try {
      await closeAgencySubscription(sub.id, note.trim() || null);
      notify.success("Subscription closed");
      onDone();
    } catch (e) {
      fail(e);
      setBusy(false);
    }
  };
  return (
    <Modal
      open={sub !== null}
      onClose={onClose}
      busy={busy}
      tone="danger"
      size="sm"
      title="Close subscription"
      description={sub ? `${sub.agencyLabel ?? `#${sub.agencyId}`} · ${sub.label}` : undefined}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button size="sm" variant="danger" onClick={() => void go()} disabled={busy}>
            {busy && <Spinner />}
            Close it
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-[var(--text-body)]">Any open payment on it is voided. This cannot be undone.</p>
      <Input label="Note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
    </Modal>
  );
}

function HistoryDialog({ sub, onClose, staff }: { sub: AgencySubscription | null; onClose: () => void; staff?: boolean }) {
  const [rows, setRows] = React.useState<SubscriptionCharge[] | null>(null);
  React.useEffect(() => {
    if (!sub) return;
    setRows(null);
    (staff ? fetchSubscriptionHistory(sub.id) : fetchMySubscriptionHistory()).then(setRows).catch(() => setRows([]));
  }, [sub, staff]);
  return (
    <Modal open={sub !== null} onClose={onClose} size="lg" title="Payment history" description={sub?.label}>
      {rows === null ? (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--text-muted)]">No payments yet.</p>
      ) : (
        <ul className="divide-y divide-[var(--border)] text-sm">
          {rows.map((c) => (
            <li key={c.id} className="flex flex-col gap-1 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="tabular-nums">
                  {c.periodFrom} → {c.periodTo} · {money(c.amountSrc, c.currencyCode)}
                </span>
                <Pill tone={TONE[c.status]}>{c.status}</Pill>
              </div>
              {c.payNote && <span className="text-xs text-[var(--text-muted)]">Agency: {c.payNote}</span>}
              {c.decisionNote && <span className="text-xs text-[var(--text-muted)]">Staff: {c.decisionNote}</span>}
              {c.proofPath && (
                <a className="text-xs text-primary-600 underline" href={toAbsolute(c.proofPath)} target="_blank" rel="noopener noreferrer">
                  Proof
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

/* ═══════════════════════════ AGENCY ══════════════════════════════════════ */

function AgencyView() {
  const user = useDashboardUser();
  const canPayPerm = (user?.permissions ?? []).includes("subscriptions.pay");
  const [sub, setSub] = React.useState<AgencySubscription | null | undefined>(undefined);
  const [paying, setPaying] = React.useState(false);
  const [history, setHistory] = React.useState(false);
  const load = React.useCallback(() => {
    fetchMySubscription()
      .then(setSub)
      .catch((e) => {
        fail(e);
        setSub(null);
      });
  }, []);
  React.useEffect(load, [load]);

  if (sub === undefined) {
    return <div className="h-40 animate-pulse rounded-[var(--radius-lg)] bg-[var(--surface-muted)]" />;
  }
  if (sub === null) {
    return (
      <Card solid>
        <CardHeader>
          <CardTitle>Subscription</CardTitle>
        </CardHeader>
        <CardBody>
          <p className="py-6 text-center text-sm text-[var(--text-muted)]">You have no active subscription.</p>
        </CardBody>
      </Card>
    );
  }
  const tone = sub.expired ? "danger" : sub.daysLeft <= 7 ? "warning" : "success";
  return (
    <>
      <Card solid>
        <CardHeader>
          <CardTitle>Subscription</CardTitle>
          <Pill tone={tone}>{sub.expired ? "Expired" : "Active"}</Pill>
        </CardHeader>
        <CardBody className="flex flex-col gap-4">
          <div>
            <div className="text-lg font-semibold">{sub.label}</div>
            <div className="text-2xl font-bold tabular-nums">{money(sub.amountSrc, sub.currencyCode)}</div>
            <div className="text-xs text-[var(--text-muted)]">
              {sub.period} · ${sub.amountBase}
            </div>
          </div>
          <div className="text-sm">
            Expires <b className="tabular-nums">{sub.expiresAt}</b>{" "}
            <span className="text-[var(--text-muted)]">
              ({sub.expired ? `${-sub.daysLeft} day(s) ago` : sub.daysLeft === 0 ? "today" : `in ${sub.daysLeft} day(s)`})
            </span>
          </div>
          {sub.openCharge?.status === "submitted" && (
            <p className="rounded-[var(--radius-md)] bg-[var(--surface-muted)] p-3 text-sm">Your payment is waiting for review.</p>
          )}
          {sub.openCharge?.status === "due" && !sub.canPay && (
            <p className="text-xs text-[var(--text-muted)]">Payment opens 7 days before the expiry date.</p>
          )}
          <div className="flex flex-wrap gap-2">
            {canPayPerm && sub.canPay && (
              <Button size="sm" onClick={() => setPaying(true)}>
                Pay
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => setHistory(true)}>
              Payment history
            </Button>
          </div>
        </CardBody>
      </Card>
      <PayDialog
        sub={paying ? sub : null}
        onClose={() => setPaying(false)}
        onDone={() => {
          setPaying(false);
          load();
        }}
      />
      <HistoryDialog sub={history ? sub : null} onClose={() => setHistory(false)} />
    </>
  );
}

function PayDialog({ sub, onClose, onDone }: { sub: AgencySubscription | null; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = React.useState("");
  const [proof, setProof] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    setNote("");
    setProof(null);
    setBusy(false);
  }, [sub]);
  const onFile = async (f: File | undefined): Promise<void> => {
    if (!f) return;
    setBusy(true);
    try {
      setProof(await uploadInvoiceProof(f));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const go = async (): Promise<void> => {
    setBusy(true);
    try {
      await submitSubscriptionPayment({ note: note.trim() || null, proofPath: proof });
      notify.success("Payment sent for review");
      onDone();
    } catch (e) {
      fail(e);
      setBusy(false);
    }
  };
  return (
    <Modal
      open={sub !== null}
      onClose={onClose}
      busy={busy}
      size="sm"
      title="Pay subscription"
      description={sub ? `${money(sub.amountSrc, sub.currencyCode)} · ${sub.label}` : undefined}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => void go()} disabled={busy}>
            {busy && <Spinner />}
            Send for review
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-xs text-[var(--text-muted)]">
          Pay us outside the platform, then tell us here. Our team approves it and your expiry moves forward.
        </p>
        <Input label="Note (transfer reference, date…)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Proof (optional — JPG, PNG, WebP or PDF)</span>
          <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={(e) => void onFile(e.target.files?.[0])} />
          {proof && <span className="text-xs text-success">Proof attached</span>}
        </label>
      </div>
    </Modal>
  );
}
