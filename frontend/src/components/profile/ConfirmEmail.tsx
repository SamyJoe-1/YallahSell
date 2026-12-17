"use client";

import * as React from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { OtpInput } from "@/components/ui/OtpInput";
import { confirmMyEmail, sendMyEmailVerification } from "@/lib/api/auth";
import { GraphQLError } from "@/lib/graphql";

const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

/** "Confirm" link beside an unverified email: sends a code, pop-up takes it. */
export function ConfirmEmail({ email, onVerified }: { email: string; onVerified: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [code, setCode] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [verifying, setVerifying] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState(false);

  const send = async (opening = false) => {
    setSending(true);
    setSent(false);
    setError(null);
    try {
      await sendMyEmailVerification();
      setSent(true);
    } catch (e) {
      // Reopened within the resend wait: the code sent moments ago still works.
      if (opening && e instanceof GraphQLError && e.code === "OTP_THROTTLED") setSent(true);
      else setError(message(e));
    } finally {
      setSending(false);
    }
  };

  const verify = async (value: string) => {
    setVerifying(true);
    setError(null);
    try {
      await confirmMyEmail(value);
      setOpen(false);
      onVerified();
    } catch (e) {
      setError(message(e));
    } finally {
      setVerifying(false);
    }
  };

  return (
    <>
      <button
        type="button"
        disabled={sending}
        onClick={() => {
          // Open first, send inside: a click must answer instantly.
          setOpen(true);
          setCode("");
          void send(true);
        }}
        className="text-xs font-semibold normal-case text-[var(--color-primary)] underline underline-offset-2"
      >
        Confirm
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        busy={verifying}
        size="sm"
        centered
        title="Confirm your email"
        description={`Enter the 6-digit code sent to ${email}.`}
        footer={
          <Button onClick={() => verify(code)} loading={verifying} disabled={code.length < 6}>
            Verify
          </Button>
        }
      >
        <div className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          {sent && !error && <Alert tone="success">Code sent. Check your inbox and spam.</Alert>}
          {/* Red boxes mean "wrong code" only: a full code the server refused. */}
          <OtpInput
            value={code}
            onChange={(v) => {
              setCode(v);
              setError(null);
            }}
            onComplete={verify}
            error={!!error && code.length === 6}
          />
          <button
            type="button"
            onClick={() => send()}
            disabled={sending}
            className="mx-auto block text-sm font-medium text-[var(--color-primary)] hover:underline disabled:opacity-50"
          >
            {sending ? "Sending…" : "Resend code"}
          </button>
        </div>
      </Modal>
    </>
  );
}
