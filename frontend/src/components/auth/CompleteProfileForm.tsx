"use client";

import * as React from "react";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { Card, CardBody, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { Select, type SelectOption } from "@/components/ui/Select";
import { PhoneField } from "@/components/orders/PhoneField";
import { COUNTRIES } from "@/lib/countries";
import { WORLD_DIAL_CODES } from "@/lib/world-dial-codes";
import { phoneCodeForCountry } from "@/lib/phone-code";
import {
  INVALID_PHONE,
  sanitizePhoneInput,
  splitForField,
  usePhoneCheck,
} from "@/lib/phone/usePhoneCheck";
import {
  checkPhone,
  completeMyProfile,
  detectCountry,
  logout,
  me,
  needsProfileCompletion,
} from "@/lib/api/auth";
import { authStore } from "@/lib/auth-store";
import { GraphQLError } from "@/lib/graphql";

const countryOptions: SelectOption[] = COUNTRIES.map((c) => ({
  value: c.code,
  label: `${c.name} (${c.dial})`,
}));

/**
 * The forced "finish your profile" step.
 *
 * Reached by the dashboard shell's redirect when a merchant has no phone or
 * country — which is what a Google sign-in leaves behind (it hands us an email
 * and nothing else). It is not optional and it is not register: the country
 * decides the account's timezone, and every date-bucketed number downstream of
 * that (reports, "today", cut-offs) is wrong until it is set.
 *
 * Lives OUTSIDE the `(dash)` group on purpose — the shell is what redirects
 * here, so rendering this inside it would loop.
 */
export function CompleteProfileForm() {
  const router = useAppRouter();
  const [ready, setReady] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErr, setFieldErr] = React.useState<Record<string, string>>({});
  const [country, setCountry] = React.useState<SelectOption | null>(null);
  const [phoneCode, setPhoneCode] = React.useState("");
  const [phone, setPhone] = React.useState("");
  // Same live server check as register: 1s after typing stops, a valid
  // number is rewritten to its clean local part (code switched if needed).
  const phoneCheck = usePhoneCheck(phone, phoneCode, country?.value, 1000, (r) => {
    if (!r.ok || !r.e164 || !r.callingCode) return;
    const next = splitForField(r.e164, r.callingCode, r.country, phoneCode);
    if (next.code !== phoneCode) setPhoneCode(next.code);
    if (next.local !== phone) setPhone(next.local);
  });

  React.useEffect(() => {
    if (!authStore.isAuthenticated) {
      router.replace("/login");
      return;
    }
    let live = true;
    me()
      .then((u) => {
        if (!live) return;
        // Nothing to complete (or not a merchant): straight on to the app.
        if (!needsProfileCompletion(u)) {
          router.replace("/dashboard/get-started");
          return;
        }
        // Keep whatever the account already has — e.g. a country but no phone.
        const have = countryOptions.find((o) => o.value === u.countryCode);
        if (have) {
          setCountry(have);
          setPhoneCode(phoneCodeForCountry(have.value));
        }
        setReady(true);
        if (!have) {
          void detectCountry().then((code) => {
            const opt = countryOptions.find((o) => o.value === code);
            if (!live || !opt) return;
            setCountry((cur) => cur ?? opt);
            setPhoneCode((cur) => cur || phoneCodeForCountry(opt.value));
          });
        }
      })
      .catch(() => {
        authStore.clear();
        router.replace("/login");
      });
    return () => {
      live = false;
    };
  }, [router]);

  const submit = async () => {
    const fe: Record<string, string> = {};
    if (!country) fe.country = "Select your country";
    if (!phoneCode.trim()) fe.phone = "Select a country code";
    else if (!phone) fe.phone = INVALID_PHONE;
    setError(null);

    setLoading(true);
    try {
      // Phone checked on every click, before the save is sent.
      if (!fe.phone) {
        const pc = await checkPhone({ phone, dialCode: phoneCode, countryCode: country?.value });
        if (!pc.ok) fe.phone = INVALID_PHONE;
      }
      setFieldErr(fe);
      if (Object.keys(fe).length) {
        setLoading(false);
        return;
      }
      await completeMyProfile({
        countryCode: country!.value,
        phone,
        phoneDialCode: phoneCode,
      });
      router.replace("/dashboard/get-started");
    } catch (err) {
      if (err instanceof GraphQLError) {
        const field = (err.details as { field?: string } | undefined)?.field;
        if (field === "phone") setFieldErr({ phone: err.message });
        else setError(err.message);
      } else {
        setError("Something went wrong.");
      }
      setLoading(false);
    }
  };

  const onLogout = async () => {
    setSigningOut(true);
    await logout(); // never throws; always clears the local session
    router.replace("/login");
  };

  if (!ready) return null;

  return (
    <Card className="overflow-hidden">
      <CardBody className="space-y-4 p-6 py-5">
        <CardTitle>Complete your profile</CardTitle>
        {error && <Alert tone="error">{error}</Alert>}

        <div className="space-y-3">
          <Select
            options={countryOptions}
            value={country}
            onChange={(v) => {
              const opt = v as SelectOption | null;
              setCountry(opt);
              const d = phoneCodeForCountry(opt?.value);
              if (d) setPhoneCode(d);
            }}
            placeholder="Select your country"
            isSearchable
            error={fieldErr.country}
          />
          <div>
            <label className="mb-1.5 block text-sm font-medium text-[var(--text)]">
              Phone
            </label>
            <PhoneField
              code={phoneCode}
              phone={phone}
              codes={WORLD_DIAL_CODES}
              showCountryName
              onCodeChange={setPhoneCode}
              onPhoneChange={(raw) => {
                setFieldErr((fe) => (fe.phone ? { ...fe, phone: "" } : fe));
                setPhone(sanitizePhoneInput(raw));
              }}
            />
            {(fieldErr.phone || (phoneCheck.result && !phoneCheck.result.ok)) && (
              <p className="mt-1.5 text-xs text-danger">{fieldErr.phone || INVALID_PHONE}</p>
            )}
          </div>
        </div>

        <Button className="w-full" onClick={submit} disabled={loading}>
          {loading ? "Saving…" : "Continue"}
        </Button>

        {/* The gate is forced, so it must never be a trap: wrong Google account,
            or simply not ready to give a phone — sign out and leave. */}
        <button
          type="button"
          onClick={onLogout}
          disabled={loading || signingOut}
          className="w-full text-center text-sm text-[var(--text-muted)] hover:underline disabled:opacity-50"
        >
          {signingOut ? "Signing out…" : "Wrong account? Sign out"}
        </button>
      </CardBody>
    </Card>
  );
}
