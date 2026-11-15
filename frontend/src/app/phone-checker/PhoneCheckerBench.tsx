"use client";

import * as React from "react";
import { Card, CardBody, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Select, type SelectOption } from "@/components/ui/Select";
import { PhoneField } from "@/components/orders/PhoneField";
import { COUNTRIES } from "@/lib/countries";
import { phoneCodeForCountry } from "@/lib/phone-code";
import { WORLD_DIAL_CODES } from "@/lib/world-dial-codes";
import { checkPhone, type PhoneCheck } from "@/lib/api/auth";
import { sanitizePhoneInput, splitForField } from "@/lib/phone/usePhoneCheck";

/**
 * /phone-checker — test bench for the server phone normalizer, outside the
 * dashboard and without registering. Calls the exact `phoneCheck` query the
 * sign-up form uses, so "Stored as" is byte-for-byte what `register` saves.
 */

const countryOptions: SelectOption[] = COUNTRIES.map((c) => ({
  value: c.code,
  label: `${c.name} (${c.dial})`,
}));

const TYPE_LABEL: Record<string, string> = {
  MOBILE: "Mobile",
  FIXED_LINE: "Landline",
  FIXED_LINE_OR_MOBILE: "Mobile or landline",
};

interface Run {
  id: number;
  typed: string;
  dialCode: string;
  country: string | null;
  result: PhoneCheck;
  field: { code: string; local: string } | null;
}

export function PhoneCheckerBench() {
  const [country, setCountry] = React.useState<SelectOption | null>(
    countryOptions.find((o) => o.value === "EG") ?? null,
  );
  const [code, setCode] = React.useState(phoneCodeForCountry("EG"));
  const [phone, setPhone] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [runs, setRuns] = React.useState<Run[]>([]);
  const seq = React.useRef(0);

  const send = async () => {
    if (!phone || busy) return;
    setBusy(true);
    const typed = phone;
    let result: PhoneCheck;
    try {
      result = await checkPhone({
        phone: typed,
        dialCode: code || undefined,
        countryCode: country?.value,
      });
    } catch (err) {
      result = {
        ok: false,
        dialCodeSwitched: false,
        reason: "REQUEST_FAILED",
        message: err instanceof Error ? err.message : "Request failed",
      };
    }
    const field =
      result.ok && result.e164 && result.callingCode
        ? splitForField(result.e164, result.callingCode, result.country, code)
        : null;
    setRuns((r) =>
      [{ id: ++seq.current, typed, dialCode: code, country: country?.value ?? null, result, field }, ...r].slice(0, 50),
    );
    setBusy(false);
  };

  const last = runs[0];

  return (
    <main className="min-h-screen bg-[var(--bg)] px-4 py-10 text-[var(--text)]">
      <div className="mx-auto max-w-3xl space-y-6">
        <header>
          <h1 className="text-2xl font-semibold">Phone checker</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Type a phone exactly like a user would, pick the code, hit Send. Same server check as
            Register — &ldquo;Stored as&rdquo; is what would be saved.
          </p>
        </header>

        <Card>
          <CardBody className="space-y-3">
            <div>
              <label className="mb-1.5 block text-sm font-medium">Country (account)</label>
              <Select
                options={countryOptions}
                value={country}
                onChange={(v) => {
                  const opt = v as SelectOption | null;
                  setCountry(opt);
                  const d = phoneCodeForCountry(opt?.value);
                  if (d) setCode(d);
                }}
                placeholder="Select country"
                isSearchable
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium">Phone</label>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void send();
                }}
                className="flex flex-col gap-2 sm:flex-row"
              >
                <div className="flex-1">
                  <PhoneField
                    code={code}
                    phone={phone}
                    codes={WORLD_DIAL_CODES}
                    showCountryName
                    onCodeChange={setCode}
                    onPhoneChange={(raw) => setPhone(sanitizePhoneInput(raw))}
                  />
                </div>
                <Button type="submit" disabled={!phone || busy}>
                  {busy ? "Checking…" : "Send"}
                </Button>
              </form>
            </div>
          </CardBody>
        </Card>

        {last && (
          <Card>
            <CardBody className="space-y-3">
              <CardTitle>
                {last.result.ok ? (
                  <span className="text-success">✓ Accepted</span>
                ) : (
                  <span className="text-danger">✗ Rejected</span>
                )}
              </CardTitle>
              <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 text-sm">
                <dt className="text-[var(--text-muted)]">You sent</dt>
                <dd className="font-mono break-all">
                  +{last.dialCode} | {last.typed}
                </dd>
                {last.result.ok ? (
                  <>
                    <dt className="text-[var(--text-muted)]">Stored as</dt>
                    <dd className="font-mono text-base font-semibold">{last.result.e164}</dd>
                    <dt className="text-[var(--text-muted)]">Field becomes</dt>
                    <dd className="font-mono">
                      +{last.field?.code} | {last.field?.local}
                    </dd>
                    <dt className="text-[var(--text-muted)]">Calling code</dt>
                    <dd className="font-mono">+{last.result.callingCode}</dd>
                    <dt className="text-[var(--text-muted)]">National number</dt>
                    <dd className="font-mono">{last.result.nationalNumber}</dd>
                    <dt className="text-[var(--text-muted)]">Number&apos;s country</dt>
                    <dd>{last.result.country ?? "—"}</dd>
                    <dt className="text-[var(--text-muted)]">Type</dt>
                    <dd>{TYPE_LABEL[last.result.type ?? ""] ?? last.result.type}</dd>
                    <dt className="text-[var(--text-muted)]">Code switched</dt>
                    <dd>
                      {last.result.dialCodeSwitched
                        ? `Yes: +${last.dialCode} → +${last.field?.code}`
                        : "No"}
                    </dd>
                  </>
                ) : (
                  <>
                    <dt className="text-[var(--text-muted)]">Reason</dt>
                    <dd className="font-mono">{last.result.reason}</dd>
                    <dt className="text-[var(--text-muted)]">User sees</dt>
                    <dd>{last.result.message}</dd>
                  </>
                )}
              </dl>
            </CardBody>
          </Card>
        )}

        {runs.length > 1 && (
          <Card>
            <CardBody>
              <CardTitle>History</CardTitle>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-[var(--text-muted)]">
                    <tr>
                      <th className="py-1.5 pr-3 font-medium">Code</th>
                      <th className="py-1.5 pr-3 font-medium">Typed</th>
                      <th className="py-1.5 pr-3 font-medium">Result</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono">
                    {runs.map((r) => (
                      <tr key={r.id} className="border-t border-[var(--border)]">
                        <td className="py-1.5 pr-3">+{r.dialCode}</td>
                        <td className="py-1.5 pr-3 break-all">{r.typed}</td>
                        <td className={`py-1.5 pr-3 ${r.result.ok ? "text-success" : "text-danger"}`}>
                          {r.result.ok
                            ? `${r.result.e164}${r.result.dialCodeSwitched ? " (switched)" : ""}`
                            : r.result.reason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardBody>
          </Card>
        )}
      </div>
    </main>
  );
}
