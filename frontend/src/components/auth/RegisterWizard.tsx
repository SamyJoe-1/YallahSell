"use client";

import * as React from "react";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Card, CardBody, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Alert } from "@/components/ui/Alert";
import { Select, type SelectOption } from "@/components/ui/Select";
import { FileDropzone } from "@/components/ui/FileDropzone";
import { Stepper } from "@/components/ui/Stepper";
import { OtpInput } from "@/components/ui/OtpInput";
import { PasswordToggle } from "@/components/ui/PasswordToggle";
import { PhoneField } from "@/components/orders/PhoneField";
import { COUNTRIES } from "@/lib/countries";
import { phoneCodeForCountry } from "@/lib/phone-code";
import { WORLD_DIAL_CODES } from "@/lib/world-dial-codes";
import {
  INVALID_PHONE,
  sanitizePhoneInput,
  splitForField,
  usePhoneCheck,
} from "@/lib/phone/usePhoneCheck";
import {
  checkPhone,
  detectCountry,
  register,
  saveAdditionalInfo,
  saveIdentity,
  verifyEmail,
  resendEmailOtp,
  me,
} from "@/lib/api/auth";
import { GraphQLError } from "@/lib/graphql";
import { useRedirectIfAuthenticated } from "@/lib/auth-store";
import type { AuthPayload } from "@/lib/api/auth";
import { LegalModal } from "@/components/legal/LegalModal";
import type { LegalDocKey } from "@/lib/marketing/content";

const STEPS = [
  { label: "Account" },
  { label: "Business" },
  { label: "Verification" },
  { label: "Confirm" },
];
/** Mode 2: the account form is the whole sign-up — nothing else is rendered. */
const SINGLE_STEP = [{ label: "Account" }];

const countryOptions: SelectOption[] = COUNTRIES.map((c) => ({
  value: c.code,
  label: `${c.name} (${c.dial})`,
}));
const experienceOptions: SelectOption[] = [
  { value: "none", label: "Just starting out" },
  { value: "lt_1", label: "Less than 1 year" },
  { value: "1_3", label: "1–3 years" },
  { value: "3_5", label: "3–5 years" },
  { value: "gt_5", label: "5+ years" },
];
const idTypeOptions: SelectOption[] = [
  { value: "personal_id", label: "National / Personal ID" },
  { value: "passport", label: "Passport" },
  { value: "driving_license", label: "Driving license" },
  { value: "other", label: "Other" },
];

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
const EMAIL_RULE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const variants = {
  enter: (dir: number) => ({ x: dir > 0 ? 64 : -64, opacity: 0, scale: 0.97 }),
  center: { x: 0, opacity: 1, scale: 1 },
  exit: (dir: number) => ({ x: dir > 0 ? -64 : 64, opacity: 0, scale: 0.97 }),
};

/**
 * `mode` mirrors the API's REGISTRATION_MODE (see the register page, which reads
 * it server-side so the value is runtime config, not baked into the bundle):
 *
 *   1 — the full 4-step wizard, account activated by an emailed OTP.
 *   2 — step 1 only. The remaining steps are never rendered and no OTP is sent;
 *       the API returns a session with `register` and we land on the dashboard.
 *
 * The two services carry the flag separately, so a mismatch is possible. The
 * component treats the API response as the authority: `mode` decides only what
 * is drawn up-front, and if the API answers without a session (it is still on
 * mode 1) the full wizard is revealed instead of dead-ending.
 */
export function RegisterWizard({
  mode = 1,
  refCode,
  codeSuffix = "",
}: {
  codeSuffix?: string;
  mode?: 1 | 2;
  /** From `?ref=CODE` on the register page — forwarded as-is to `register()`. */
  refCode?: string;
}) {
  const router = useAppRouter();
  useRedirectIfAuthenticated(router, me);
  const [steps, setSteps] = React.useState(mode === 2 ? SINGLE_STEP : STEPS);
  const [[step, dir], setStep] = React.useState<[number, number]>([0, 0]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErr, setFieldErr] = React.useState<Record<string, string>>({});
  const [regToken, setRegToken] = React.useState<string | null>(null);

  // Step 1
  const [firstName, setFirstName] = React.useState("");
  const [lastName, setLastName] = React.useState("");
  const [country, setCountry] = React.useState<SelectOption | null>(null);
  // Empty until the country is known — detected from the visitor's IP below,
  // or picked by hand. Never a hardcoded country (it used to be Saudi for all).
  const [phoneCode, setPhoneCode] = React.useState("");
  const [phone, setPhone] = React.useState("");
  // Live server check (same normalizer register runs). A valid number is
  // rewritten in place to its clean local part — `+2001007415987` becomes
  // `1007415987` under +20, an Egyptian number pasted under +966 flips the
  // code to +20 (the selected COUNTRY is left alone).
  // Runs 1s after the user stops typing; a valid answer rewrites the field.
  const phoneCheck = usePhoneCheck(phone, phoneCode, country?.value, 1000, (r) => {
    if (!r.ok || !r.e164 || !r.callingCode) return;
    const next = splitForField(r.e164, r.callingCode, r.country, phoneCode);
    if (next.code !== phoneCode) setPhoneCode(next.code);
    if (next.local !== phone) setPhone(next.local);
  });
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPw, setShowPw] = React.useState(false);
  const [terms, setTerms] = React.useState(false);
  const [legalDoc, setLegalDoc] = React.useState<LegalDocKey | null>(null);
  // Step 2
  const [storeName, setStoreName] = React.useState("");
  const [experience, setExperience] = React.useState<SelectOption | null>(null);
  const [concern, setConcern] = React.useState("");
  // Step 3
  const [idType, setIdType] = React.useState<SelectOption>(idTypeOptions[0]);
  const [frontDoc, setFrontDoc] = React.useState<string | null>(null);
  const [backDoc, setBackDoc] = React.useState<string | null>(null);
  // Step 4
  const [code, setCode] = React.useState("");
  const [resent, setResent] = React.useState(false);

  // Preselect the visitor's country from their IP — only if they haven't
  // already chosen one by the time the answer lands.
  React.useEffect(() => {
    let live = true;
    void detectCountry().then((code) => {
      const opt = countryOptions.find((o) => o.value === code);
      if (!live || !opt) return;
      setCountry((cur) => cur ?? opt);
      setPhoneCode((cur) => cur || phoneCodeForCountry(opt.value));
    });
    return () => {
      live = false;
    };
  }, []);

  const go = (to: number, direction: number) => {
    setError(null);
    setFieldErr({});
    setStep([to, direction]);
  };

  const apiError = (err: unknown) =>
    setError(err instanceof GraphQLError ? err.message : "Something went wrong.");

  /** Registration finished and we hold a session — leave the wizard. */
  const finish = (payload: AuthPayload) => {
    if (payload.legacyLoginUrl) {
      // Legacy V1 Bridge (docs/LEGACY_V1_BRIDGE.md) — top-level navigation,
      // not a fetch, so the old app can set its session cookie normally.
      window.location.href = payload.legacyLoginUrl;
    } else {
      router.push("/dashboard/get-started");
    }
  };

  // ── Step 1: create the (draft) account ──
  const submitStep1 = async () => {
    const fe: Record<string, string> = {};
    if (!firstName.trim()) fe.firstName = "Required";
    if (!lastName.trim()) fe.lastName = "Required";
    if (!country) fe.country = "Select your country";
    if (!phoneCode.trim()) fe.phone = "Select a country code";
    else if (!phone) fe.phone = "Enter your phone number";
    if (!EMAIL_RULE.test(email.trim())) fe.email = "Enter a valid email";
    if (!PASSWORD_RULE.test(password))
      fe.password = "8+ chars with upper, lower and a number";
    if (!terms) fe.terms = "You must accept the Terms to continue";

    setLoading(true);
    try {
      // Phone is checked on EVERY click, before `register` is called, even
      // when other fields are still missing — all errors show at once. The
      // live check may still be debouncing; the server re-runs it on register.
      if (!fe.phone) {
        const pc = await checkPhone({
          phone,
          dialCode: phoneCode,
          countryCode: country?.value,
        });
        if (!pc.ok) fe.phone = INVALID_PHONE;
      }
      setFieldErr(fe);
      if (Object.keys(fe).length) return;

      const res = await register({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        countryCode: country!.value,
        phone,
        phoneDialCode: phoneCode,
        email: email.trim(),
        password,
        acceptTerms: terms,
        ref: refCode,
      });
      setRegToken(res.registrationToken);
      if (res.payload) {
        // Single-step mode — already signed in, nothing left to collect.
        finish(res.payload);
        return;
      }
      // No session came back: the API is on the full flow whatever this
      // component was told, so make the remaining steps reachable.
      if (mode === 2) setSteps(STEPS);
      go(1, 1);
    } catch (err) {
      apiError(err);
    } finally {
      setLoading(false);
    }
  };

  // ── Step 2: optional business info ──
  const submitStep2 = async () => {
    if (!regToken) return go(2, 1);
    setLoading(true);
    try {
      if (storeName || experience || concern) {
        await saveAdditionalInfo({
          registrationToken: regToken,
          storeName: storeName || undefined,
          dropshippingExperience: experience?.value,
          mainConcern: concern || undefined,
        });
      }
      go(2, 1);
    } catch (err) {
      apiError(err);
    } finally {
      setLoading(false);
    }
  };

  // ── Step 3: optional KYC ──
  const submitStep3 = async () => {
    if (!regToken) return go(3, 1);
    setLoading(true);
    try {
      if (frontDoc) {
        await saveIdentity({
          registrationToken: regToken,
          type: idType.value,
          frontBase64: frontDoc,
          backBase64: backDoc ?? undefined,
        });
      }
      go(3, 1);
    } catch (err) {
      apiError(err);
    } finally {
      setLoading(false);
    }
  };

  // ── Step 4: verify email + finish ──
  const submitStep4 = async (value?: string) => {
    if (!regToken) return;
    setLoading(true);
    setError(null);
    try {
      finish(await verifyEmail(regToken, value ?? code));
    } catch (err) {
      apiError(err);
      setLoading(false);
    }
  };

  const resend = async () => {
    if (!regToken) return;
    try {
      await resendEmailOtp(regToken);
      setResent(true);
      setTimeout(() => setResent(false), 4000);
    } catch (err) {
      apiError(err);
    }
  };

  return (
    <>
    <Card className="overflow-hidden">
      <CardBody className="space-y-4 p-6 py-5">
        <CardTitle>Create your account</CardTitle>

        {/* A one-step "wizard" has no progress to show. */}
        {steps.length > 1 && <Stepper steps={steps} current={step} />}

        {error && <Alert tone="error">{error}</Alert>}

        <div className="relative">
          <AnimatePresence mode="wait" custom={dir} initial={false}>
            <motion.div
              key={step}
              custom={dir}
              variants={variants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
            >
              {step === 0 && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <Input label="First name" placeholder="e.g. John" value={firstName} onChange={(e) => setFirstName(e.target.value)} error={fieldErr.firstName} />
                    <Input label="Last name" placeholder="e.g. Doe" value={lastName} onChange={(e) => setLastName(e.target.value)} error={fieldErr.lastName} />
                  </div>
                  <Select
                    options={countryOptions}
                    value={country}
                    onChange={(v) => {
                      const opt = v as SelectOption | null;
                      setCountry(opt);
                      // Seed the phone prefix from the chosen country.
                      const d = phoneCodeForCountry(opt?.value);
                      if (d) setPhoneCode(d);
                    }}
                    placeholder="Select your country"
                    isSearchable
                    error={fieldErr.country}
                  />
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-[var(--text)]">Phone</label>
                    <PhoneField
                      code={phoneCode}
                      phone={phone}
                      codes={WORLD_DIAL_CODES}
                      showCountryName
                      onCodeChange={setPhoneCode}
                      onPhoneChange={(raw) => {
                        // A stale submit error must not outlive the edit.
                        setFieldErr((fe) => (fe.phone ? { ...fe, phone: "" } : fe));
                        setPhone(sanitizePhoneInput(raw));
                      }}
                    />
                    {(fieldErr.phone || (phoneCheck.result && !phoneCheck.result.ok)) && (
                      <p className="mt-1.5 text-xs text-danger">{fieldErr.phone || INVALID_PHONE}</p>
                    )}
                  </div>
                  <Input label="Email" type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} error={fieldErr.email} />
                  <Input
                    label="Password"
                    type={showPw ? "text" : "password"}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    error={fieldErr.password}
                    rightSlot={
                      <PasswordToggle visible={showPw} onToggle={() => setShowPw((s) => !s)} />
                    }
                  />
                  <Checkbox
                    checked={terms}
                    onChange={(e) => setTerms(e.target.checked)}
                    error={fieldErr.terms}
                    label={
                      <>
                        I have read and agree to{" "}
                        <button
                          type="button"
                          onClick={(e) => { e.preventDefault(); setLegalDoc("terms"); }}
                          className="font-medium text-primary-600 hover:underline dark:text-primary-300"
                        >
                          Terms
                        </button>{" "}
                        and{" "}
                        <button
                          type="button"
                          onClick={(e) => { e.preventDefault(); setLegalDoc("privacy"); }}
                          className="font-medium text-primary-600 hover:underline dark:text-primary-300"
                        >
                          Policy
                        </button>.
                      </>
                    }
                  />
                </div>
              )}

              {step === 1 && (
                <div className="space-y-4">
                  <Input label="Store name" placeholder="Optional" value={storeName} onChange={(e) => setStoreName(e.target.value)} />
                  <Select
                    label="Years of experience in drop-shipping"
                    options={experienceOptions}
                    value={experience}
                    onChange={(v) => setExperience(v as SelectOption | null)}
                    placeholder="Select"
                    isClearable
                  />
                  <Textarea label="What concerns you the most / your main problem?" placeholder="Optional — tell us how we can help" value={concern} onChange={(e) => setConcern(e.target.value)} />
                  <p className="text-xs text-[var(--text-muted)]">This step is optional — you can skip it.</p>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <Select label="Document type" options={idTypeOptions} value={idType} onChange={(v) => setIdType(v as SelectOption)} isSearchable={false} />
                  <FileDropzone label="Front of document" value={frontDoc} onChange={(d) => setFrontDoc(d)} />
                  <FileDropzone label="Back of document (optional)" value={backDoc} onChange={(d) => setBackDoc(d)} />
                  <p className="text-xs text-[var(--text-muted)]">This step is optional — you can skip and verify later.</p>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-5">
                  <div className="text-center">
                    <p className="text-sm text-[var(--text-muted)]">
                      We sent a 6-digit code to <span className="font-medium text-[var(--text)]">{email}</span>.
                      Enter it to activate your account.
                    </p>
                  </div>
                  <OtpInput value={code} onChange={setCode} onComplete={(v) => submitStep4(v)} error={!!error} />
                  {resent && <Alert tone="success">A new code has been sent.</Alert>}
                  <p className="text-center text-sm text-[var(--text-muted)]">
                    Didn&apos;t get it?{" "}
                    <button type="button" onClick={resend} className="font-medium text-primary-600 hover:underline dark:text-primary-300">Resend code</button>
                  </p>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Footer navigation */}
        <div className="flex items-center gap-3 pt-1">
          {step > 0 && step < 3 && (
            <Button variant="ghost" onClick={() => go(step - 1, -1)} disabled={loading}>
              ← Back
            </Button>
          )}
          <div className="flex-1" />
          {(step === 1 || step === 2) && (
            <Button variant="text" onClick={() => go(step + 1, 1)} disabled={loading}>
              Skip
            </Button>
          )}
          {step === 0 && (
            <Button onClick={submitStep1} loading={loading} fullWidth>
              Create account
            </Button>
          )}
          {step === 1 && (
            <Button onClick={submitStep2} loading={loading}>
              Continue
            </Button>
          )}
          {step === 2 && (
            <Button onClick={submitStep3} loading={loading}>
              Continue
            </Button>
          )}
          {step === 3 && (
            <Button onClick={() => submitStep4()} loading={loading} disabled={code.length < 6} fullWidth>
              Verify &amp; finish
            </Button>
          )}
        </div>

        {step === 0 && (
          <p className="text-center text-sm text-[var(--text-muted)]">
            Already have an account?{" "}
            <Link href={`/login${codeSuffix}`} className="font-semibold text-primary-600 hover:underline dark:text-primary-300">Sign in</Link>
          </p>
        )}
      </CardBody>
    </Card>
    <LegalModal
      slug={legalDoc}
      open={legalDoc !== null}
      onClose={() => setLegalDoc(null)}
    />
    </>
  );
}
