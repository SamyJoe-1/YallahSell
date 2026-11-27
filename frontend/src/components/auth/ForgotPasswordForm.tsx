"use client";

import * as React from "react";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import Link from "next/link";
import { Card, CardBody, CardTitle, CardDescription } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { OtpInput } from "@/components/ui/OtpInput";
import { PasswordToggle } from "@/components/ui/PasswordToggle";
import {
  requestPasswordReset,
  verifyPasswordResetCode,
  resetPassword,
} from "@/lib/api/auth";
import { GraphQLError } from "@/lib/graphql";

type Step = "email" | "otp" | "password" | "done";
const RESEND_COOLDOWN_S = 30;

export function ForgotPasswordForm({ codeSuffix = "" }: { codeSuffix?: string }) {
  const router = useAppRouter();
  const [step, setStep] = React.useState<Step>("email");
  const [email, setEmail] = React.useState("");
  const [code, setCode] = React.useState("");
  const [resetToken, setResetToken] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [showPw, setShowPw] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [cooldown, setCooldown] = React.useState(0);

  React.useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const fail = (err: unknown, fallback: string) =>
    setError(err instanceof GraphQLError ? err.message : fallback);

  // ── Step 1: request the code ──
  const onRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await requestPasswordReset(email.trim());
      setStep("otp");
      setCooldown(RESEND_COOLDOWN_S);
    } catch (err) {
      fail(err, "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  const onResend = async () => {
    setError(null);
    try {
      await requestPasswordReset(email.trim());
      setCooldown(RESEND_COOLDOWN_S);
    } catch (err) {
      fail(err, "Could not resend the code.");
    }
  };

  // ── Step 2: verify the code ──
  const onVerify = async (value?: string) => {
    setError(null);
    setLoading(true);
    try {
      const token = await verifyPasswordResetCode(email.trim(), value ?? code);
      setResetToken(token);
      setStep("password");
    } catch (err) {
      fail(err, "Invalid code.");
    } finally {
      setLoading(false);
    }
  };

  // ── Step 3: set the new password ──
  const onReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      await resetPassword(resetToken, password);
      setStep("done");
    } catch (err) {
      fail(err, "Could not reset the password.");
    } finally {
      setLoading(false);
    }
  };

  // ── Step 4: done ──
  if (step === "done") {
    return (
      <Card>
        <CardBody className="space-y-5 text-center">
          <div>
            <CardTitle>Password updated 🎉</CardTitle>
            <CardDescription>
              Your password has been changed and all other devices were signed
              out. Sign in with your new password.
            </CardDescription>
          </div>
          <Button fullWidth onClick={() => router.push(`/login${codeSuffix}`)}>
            Go to sign in
          </Button>
        </CardBody>
      </Card>
    );
  }

  // ── Step 3 screen: new password ──
  if (step === "password") {
    return (
      <Card>
        <CardBody className="space-y-5">
          <div>
            <CardTitle>Set a new password</CardTitle>
            <CardDescription>
              Your code is verified. Choose a new password for{" "}
              <strong>{email.trim()}</strong>.
            </CardDescription>
          </div>

          {error && <Alert tone="error">{error}</Alert>}

          <form onSubmit={onReset} className="space-y-4">
            <Input
              label="New password"
              type={showPw ? "text" : "password"}
              autoComplete="new-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              hint="At least 8 characters with upper, lower and a number."
              rightSlot={
                <PasswordToggle visible={showPw} onToggle={() => setShowPw((s) => !s)} />
              }
            />
            <Input
              label="Confirm new password"
              type={showPw ? "text" : "password"}
              autoComplete="new-password"
              placeholder="••••••••"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              rightSlot={
                <PasswordToggle visible={showPw} onToggle={() => setShowPw((s) => !s)} />
              }
            />

            <Button
              type="submit"
              fullWidth
              loading={loading}
              disabled={password.length === 0 || confirm.length === 0}
            >
              Update password
            </Button>
          </form>
        </CardBody>
      </Card>
    );
  }

  // ── Step 2 screen: OTP ──
  if (step === "otp") {
    return (
      <Card>
        <CardBody className="space-y-5">
          <div>
            <CardTitle>Enter your code</CardTitle>
            <CardDescription>
              If an account exists for <strong>{email.trim()}</strong>, we sent
              a 6-digit code. Enter it to continue.
            </CardDescription>
          </div>

          {error && <Alert tone="error">{error}</Alert>}

          <OtpInput
            value={code}
            onChange={setCode}
            onComplete={(v) => onVerify(v)}
            error={!!error}
          />

          <Button
            fullWidth
            loading={loading}
            onClick={() => onVerify()}
            disabled={code.length < 6}
          >
            Verify code
          </Button>

          <div className="flex items-center justify-between text-sm">
            <button
              type="button"
              onClick={() => { setStep("email"); setCode(""); setError(null); }}
              className="text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              ← Change email
            </button>
            <button
              type="button"
              onClick={onResend}
              disabled={cooldown > 0}
              className="font-medium text-primary-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50 dark:text-primary-300"
            >
              {cooldown > 0 ? `Resend code (${cooldown}s)` : "Resend code"}
            </button>
          </div>
        </CardBody>
      </Card>
    );
  }

  // ── Step 1 screen: email ──
  return (
    <Card>
      <CardBody className="space-y-5">
        <div>
          <CardTitle>Forgot your password?</CardTitle>
          <CardDescription>
            Enter your account email and we&apos;ll send you a reset code.
          </CardDescription>
        </div>

        {error && <Alert tone="error">{error}</Alert>}

        <form onSubmit={onRequest} className="space-y-4">
          <Input
            label="Email"
            type="email"
            placeholder="you@example.com"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button type="submit" fullWidth loading={loading} disabled={email.trim().length === 0}>
            Send reset code
          </Button>
        </form>

        <p className="text-center text-sm text-[var(--text-muted)]">
          Remembered it?{" "}
          <Link
            href={`/login${codeSuffix}`}
            className="font-medium text-primary-600 hover:underline dark:text-primary-300"
          >
            Back to sign in
          </Link>
        </p>
      </CardBody>
    </Card>
  );
}
