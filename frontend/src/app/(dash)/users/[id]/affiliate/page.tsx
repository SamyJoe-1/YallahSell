"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { AgencyCard } from "./AgencyCard";
import { ErrorState } from "@/components/feedback/ErrorState";
import { CountryFlag } from "@/lib/flag";
import { notify } from "@/lib/notify";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import {
  fetchAffiliateProfile,
  generateAffiliateCode,
  saveAffiliateRates,
  type AffiliateProfile,
  type AffiliateRateInput,
} from "@/lib/api/affiliate";

/** Mirrors the server rule: letters + digits only, 3–32. */
const CODE_RE = /^[A-Za-z0-9]{3,32}$/;
/** Up to 2 decimals; empty = "not paid". */
const AMOUNT_RE = /^(\d{1,9}(\.\d{1,2})?)?$/;

/** The three commission types, in display order. */
type Part = "amount" | "upsellAmount" | "crossAmount";
const PARTS: { key: Part; label: string; hint: string }[] = [
  { key: "amount", label: "Per delivered order", hint: "Once per order" },
  { key: "upsellAmount", label: "Per up-sell item", hint: "Each up-sell unit" },
  { key: "crossAmount", label: "Per cross-sell item", hint: "Each cross-sell unit" },
];
type Amounts = Record<Part, string>;
const EMPTY: Amounts = { amount: "", upsellAmount: "", crossAmount: "" };
const toAmounts = (r: {
  amount: string | null;
  upsellAmount: string | null;
  crossAmount: string | null;
}): Amounts => ({
  amount: r.amount ?? "",
  upsellAmount: r.upsellAmount ?? "",
  crossAmount: r.crossAmount ?? "",
});
const isPaid = (v: string): boolean => v.trim() !== "" && Number(v) > 0;
const anyPaid = (a: Amounts): boolean => PARTS.some((p) => isPaid(a[p.key]));
const toInput = (countryId: number, a: Amounts): AffiliateRateInput => ({
  countryId,
  amount: a.amount.trim() || null,
  upsellAmount: a.upsellAmount.trim() || null,
  crossAmount: a.crossAmount.trim() || null,
});
const sameAmounts = (a: Amounts, b: Amounts): boolean =>
  PARTS.every((p) => a[p.key].trim() === b[p.key].trim());

/** Three amount boxes. Stacks on a phone, one row from sm up. */
function AmountFields({
  value,
  onChange,
  currency,
  label,
}: {
  value: Amounts;
  onChange: (next: Amounts) => void;
  currency: string;
  label: string;
}) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
      {PARTS.map((p) => {
        const v = value[p.key];
        const bad = !AMOUNT_RE.test(v.trim());
        return (
          <label key={p.key} className="flex min-w-0 flex-col gap-1 text-xs font-medium">
            <span className="truncate">{p.label}</span>
            <div className="relative">
              <input
                inputMode="decimal"
                value={v}
                placeholder="—"
                onChange={(e) => onChange({ ...value, [p.key]: e.target.value })}
                aria-label={`${p.label} — ${label}`}
                title={p.hint}
                className={
                  "h-10 w-full min-w-0 rounded-[var(--radius-md)] border bg-[var(--surface)] ps-2 pe-12 text-end text-sm font-normal outline-none focus:border-primary-500 " +
                  (bad ? "border-danger" : "border-[var(--border)]")
                }
              />
              <span className="pointer-events-none absolute inset-y-0 end-2 flex items-center text-[10px] text-[var(--text-muted)]">
                {currency}
              </span>
            </div>
          </label>
        );
      })}
    </div>
  );
}

/**
 * Affiliate (099) — left: the per-country commission records; right: the one
 * referral link. The link is the normal register URL plus `?ref=<code>`;
 * commission itself is paid by the backend when a referred merchant's order
 * settles — nothing on this page moves money.
 */
export default function UserAffiliatePage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  if (!/^\d+$/.test(id)) return <ErrorState code={404} />;
  return <AffiliateView userId={id} />;
}

function AffiliateView({ userId }: { userId: string }) {
  const router = useAppRouter();
  const [profile, setProfile] = React.useState<AffiliateProfile | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [code, setCode] = React.useState("");
  const [generating, setGenerating] = React.useState(false);
  // countryId → edited amounts, for records that already exist.
  const [draft, setDraft] = React.useState<Record<number, Amounts>>({});
  const [saving, setSaving] = React.useState(false);
  // "Add new record" form.
  const [adding, setAdding] = React.useState(false);
  const [newCountry, setNewCountry] = React.useState("");
  const [newAmounts, setNewAmounts] = React.useState<Amounts>(EMPTY);

  const load = React.useCallback(async () => {
    try {
      const p = await fetchAffiliateProfile(userId);
      setProfile(p);
      setCode(p.code ?? "");
      setDraft(
        Object.fromEntries(
          p.rates
            .filter((r) => r.amount || r.upsellAmount || r.crossAmount)
            .map((r) => [r.countryId, toAmounts(r)]),
        ),
      );
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the affiliate.");
    }
  }, [userId]);
  React.useEffect(() => {
    void load();
  }, [load]);

  const link =
    profile?.code && typeof window !== "undefined"
      ? `${window.location.origin}/register/${profile.code}`
      : null;
  const codeValid = CODE_RE.test(code);

  const generate = async (): Promise<void> => {
    if (!codeValid || generating) return;
    setGenerating(true);
    try {
      await generateAffiliateCode(userId, code);
      notify.success("Referral link saved");
      await load();
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "Could not save the link.");
    } finally {
      setGenerating(false);
    }
  };

  const copy = async (): Promise<void> => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      notify.success("Link copied");
    } catch {
      notify.info(link);
    }
  };

  const persist = async (
    rows: AffiliateRateInput[],
    ok: string,
  ): Promise<boolean> => {
    setSaving(true);
    try {
      await saveAffiliateRates(userId, rows);
      notify.success(ok);
      await load();
      return true;
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "Could not save the rates.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  if (error) {
    return (
      <div className="p-6">
        <Card>
          <CardBody>
            <p className="text-sm text-danger">{error}</p>
          </CardBody>
        </Card>
      </div>
    );
  }
  if (!profile) {
    return <div className="p-6 text-sm text-[var(--text-muted)]">Loading…</div>;
  }

  const hasRecord = (r: AffiliateProfile["rates"][number]): boolean =>
    Boolean(r.amount || r.upsellAmount || r.crossAmount);
  const records = profile.rates.filter(hasRecord);
  const available = profile.rates.filter((r) => !hasRecord(r));
  const draftOf = (r: AffiliateProfile["rates"][number]): Amounts =>
    draft[r.countryId] ?? toAmounts(r);
  const changed = records.filter((r) => !sameAmounts(draftOf(r), toAmounts(r)));
  const invalid = changed.some((r) =>
    PARTS.some((p) => !AMOUNT_RE.test(draftOf(r)[p.key].trim())),
  );
  const newValid =
    newCountry !== "" &&
    PARTS.every((p) => AMOUNT_RE.test(newAmounts[p.key].trim())) &&
    anyPaid(newAmounts);
  const picked = available.find((r) => String(r.countryId) === newCountry);

  const addRecord = async (): Promise<void> => {
    if (!newValid || saving) return;
    const done = await persist(
      [toInput(Number(newCountry), newAmounts)],
      "Commission added",
    );
    if (done) {
      setAdding(false);
      setNewCountry("");
      setNewAmounts(EMPTY);
    }
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold tracking-tight">
          Affiliate <span className="text-[var(--text-muted)]">#{userId}</span>
        </h1>
        <Button
          variant="outline"
          size="sm"
          onClick={() => router.push(`/users?referredBy=${userId}`)}
        >
          View users ({profile.referredCount})
        </Button>
      </div>

      <div className="grid items-stretch gap-5 lg:grid-cols-2">
        {/* LEFT — commission records */}
        <Card solid className="flex h-full flex-col">
          <CardHeader>
            <CardTitle>Commission</CardTitle>
          </CardHeader>
          <CardBody className="flex flex-1 flex-col gap-4">
            <p className="text-xs text-[var(--text-muted)]">
              Paid into this user&apos;s wallet when an order of a merchant he
              referred is delivered (or marked paid, for Payment ON orders), in
              the country&apos;s currency. Set any mix of the three types per
              country; leave a box empty to not pay that type. Up-sell and
              cross-sell pay for every unit of that kind on the order. A reset
              or refunded order rejects it; returns do not take it back.
            </p>

            <div className="flex min-h-[12rem] flex-1 flex-col gap-3 overflow-y-auto">
              {records.map((r) => (
                <div
                  key={r.countryId}
                  className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--border)] p-3"
                >
                  <div className="flex items-center gap-2">
                    <CountryFlag
                      code={r.countryCode}
                      size={18}
                      className="shrink-0 rounded-[2px] ring-1 ring-black/10 dark:ring-white/15"
                    />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {r.countryName}
                    </span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void persist([toInput(r.countryId, EMPTY)], "Record removed")
                      }
                      aria-label={`Remove ${r.countryName}`}
                      className="h-8 w-8 shrink-0 rounded-[var(--radius-md)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-danger"
                    >
                      ✕
                    </button>
                  </div>
                  <AmountFields
                    value={draftOf(r)}
                    onChange={(next) =>
                      setDraft((d) => ({ ...d, [r.countryId]: next }))
                    }
                    currency={r.currencyCode}
                    label={r.countryName}
                  />
                </div>
              ))}
              {records.length === 0 && !adding && (
                <div className="flex flex-1 items-center justify-center rounded-[var(--radius-md)] border border-dashed border-[var(--border)] p-6 text-sm text-[var(--text-muted)]">
                  No commission records yet.
                </div>
              )}
            </div>

            {adding && (
              <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-3">
                <label className="flex min-w-0 flex-col gap-1 text-xs font-medium">
                  Country
                  <select
                    value={newCountry}
                    onChange={(e) => setNewCountry(e.target.value)}
                    className="h-10 w-full min-w-0 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm font-normal outline-none focus:border-primary-500"
                  >
                    <option value="">Select a country…</option>
                    {available.map((r) => (
                      <option key={r.countryId} value={r.countryId}>
                        {r.countryName} ({r.currencyCode})
                      </option>
                    ))}
                  </select>
                </label>
                <AmountFields
                  value={newAmounts}
                  onChange={setNewAmounts}
                  currency={picked?.currencyCode ?? ""}
                  label="new record"
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    onClick={() => void addRecord()}
                    loading={saving}
                    disabled={!newValid}
                  >
                    Add
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setAdding(false);
                      setNewCountry("");
                      setNewAmounts(EMPTY);
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                variant="outline"
                onClick={() => setAdding(true)}
                disabled={adding || available.length === 0}
              >
                + Add new record
              </Button>
              <Button
                onClick={() =>
                  void persist(
                    changed.map((r) => toInput(r.countryId, draftOf(r))),
                    "Commission rates saved",
                  )
                }
                loading={saving}
                disabled={!changed.length || invalid}
              >
                Save{changed.length ? ` (${changed.length})` : ""}
              </Button>
            </div>
          </CardBody>
        </Card>

        {/* RIGHT — referral link */}
        <Card solid className="flex h-full flex-col">
          <CardHeader>
            <CardTitle>Referral link</CardTitle>
          </CardHeader>
          <CardBody className="flex flex-1 flex-col gap-5">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-3">
                <div className="text-xs text-[var(--text-muted)]">
                  Referred merchants
                </div>
                <div className="mt-1 text-2xl font-semibold">
                  {profile.referredCount}
                </div>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-3">
                <div className="text-xs text-[var(--text-muted)]">
                  Countries with commission
                </div>
                <div className="mt-1 text-2xl font-semibold">{records.length}</div>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <Input
                label="Code"
                value={code}
                maxLength={32}
                onChange={(e) => setCode(e.target.value.replace(/[^A-Za-z0-9]/g, ""))}
                placeholder="e.g. ahmed2026"
                onKeyDown={(e) => {
                  if (e.key === "Enter") void generate();
                }}
              />
              <Button
                onClick={() => void generate()}
                loading={generating}
                disabled={!codeValid || code === (profile.code ?? "")}
              >
                {profile.code ? "Update" : "Generate"}
              </Button>
            </div>

            {link ? (
              <div className="flex flex-col gap-2">
                <div className="text-xs font-medium">Register link</div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <code className="min-w-0 flex-1 break-all rounded-[var(--radius-md)] bg-[var(--surface-muted)] px-3 py-2 text-xs">
                    {link}
                  </code>
                  <Button variant="secondary" size="sm" onClick={() => void copy()}>
                    Copy
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-[var(--text-muted)]">
                No link yet — type a code and hit Generate.
              </p>
            )}

            <div className="mt-auto flex flex-col gap-2 rounded-[var(--radius-md)] bg-[var(--surface-muted)] p-4 text-xs text-[var(--text-muted)]">
              <div className="text-sm font-medium text-[var(--text)]">
                How it works
              </div>
              <p>1. A merchant registers through this link and is tied to this user.</p>
              <p>
                2. When one of that merchant&apos;s orders is delivered (or marked
                paid), the commission for the order&apos;s country is credited to
                this user&apos;s wallet.
              </p>
              <p>
                3. The wallet shows the order id and the merchant id only — the
                order itself stays private.
              </p>
              <p>
                4. Changing the code only changes the link; merchants who already
                registered stay linked.
              </p>
            </div>
          </CardBody>
        </Card>
      </div>

      <AgencyCard userId={userId} code={profile.code} />
    </div>
  );
}
