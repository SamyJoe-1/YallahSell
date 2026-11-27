"use client";

import * as React from "react";
import Script from "next/script";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import Link from "next/link";
import { Card, CardBody, CardTitle, CardDescription } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Alert } from "@/components/ui/Alert";
import { OtpInput } from "@/components/ui/OtpInput";
import { PasswordToggle } from "@/components/ui/PasswordToggle";
import {
  authConfig,
  login,
  loginWithGoogle,
  me,
  needsProfileCompletion,
  verifyLoginOtp,
} from "@/lib/api/auth";
import { useRedirectIfAuthenticated } from "@/lib/auth-store";
import { GraphQLError } from "@/lib/graphql";

// Google Identity Services puts its API on window.google once gsi/client loads.
declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(config: {
            client_id: string;
            callback: (resp: { credential: string }) => void;
            ux_mode?: "popup" | "redirect";
          }): void;
          renderButton(parent: HTMLElement, options: Record<string, unknown>): void;
        };
      };
    };
  }
}

export function LoginForm({ codeSuffix = "" }: { codeSuffix?: string }) {
  const router = useAppRouter();
  useRedirectIfAuthenticated(router, me);
  const [identifier, setIdentifier] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPw, setShowPw] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // 2FA step
  const [challenge, setChallenge] = React.useState<{ token: string; target?: string } | null>(null);
  const [code, setCode] = React.useState("");

  // Google sign-in: client ID comes from the API (see api-url.ts for why this
  // isn't baked in as NEXT_PUBLIC_), and GIS renders its real button into a
  // hidden node that our styled button forwards clicks to — GIS doesn't let a
  // fully custom element open the consent popup directly.
  const [googleClientId, setGoogleClientId] = React.useState<string | null>(null);
  const [gsiReady, setGsiReady] = React.useState(false);
  const gsiButtonHostRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    authConfig()
      .then((c) => setGoogleClientId(c.googleClientId || null))
      .catch(() => setGoogleClientId(null));
  }, []);

  const onGoogleCredential = React.useCallback(async (resp: { credential: string }) => {
    setError(null);
    setLoading(true);
    try {
      const payload = await loginWithGoogle(resp.credential);
      if (needsProfileCompletion(payload.user)) {
        // A Google account arrives with no phone/country. The legacy V1 bridge
        // needs a phone to create its row, so following it first lands the user
        // on the old app's login page and the forced form never gets a turn.
        router.replace("/complete-profile");
      } else if (payload.legacyLoginUrl) {
        // Legacy V1 Bridge — same as password login, see docs/LEGACY_V1_BRIDGE.md.
        window.location.href = payload.legacyLoginUrl;
      } else {
        router.push("/dashboard/get-started");
      }
    } catch (err) {
      setError(err instanceof GraphQLError ? err.message : "Google sign-in failed.");
      setLoading(false);
    }
  }, [router]);

  // GIS keeps the callback it was initialized with, so route it through a ref:
  // initialize() then runs once instead of on every render.
  const credentialRef = React.useRef(onGoogleCredential);
  credentialRef.current = onGoogleCredential;

  // GIS's button lives in a cross-origin iframe, so we can't forward a click to
  // it from script. Instead it is rendered at full width, transparent, ON TOP
  // of our styled button — the user's click lands on the real thing.
  React.useEffect(() => {
    const host = gsiButtonHostRef.current;
    const google = window.google;
    if (!gsiReady || !googleClientId || !host || !google) return;
    google.accounts.id.initialize({
      client_id: googleClientId,
      callback: (resp) => credentialRef.current(resp),
      ux_mode: "popup",
    });
    const render = () => {
      host.innerHTML = "";
      const width = Math.min(400, Math.max(200, Math.round(host.offsetWidth)));
      google.accounts.id.renderButton(host, { type: "standard", size: "large", width });
    };
    render();
    const ro = new ResizeObserver(render);
    ro.observe(host);
    return () => ro.disconnect();
  }, [gsiReady, googleClientId]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await login(identifier.trim(), password);
      if (res.status === "OTP_REQUIRED" && res.challengeToken) {
        setChallenge({ token: res.challengeToken, target: res.otpTarget });
      } else if (res.payload?.legacyLoginUrl) {
        // Legacy V1 Bridge (docs/LEGACY_V1_BRIDGE.md) — top-level navigation,
        // not a fetch, so the old app can set its session cookie normally.
        window.location.href = res.payload.legacyLoginUrl;
      } else {
        router.push("/dashboard/get-started");
      }
    } catch (err) {
      setError(err instanceof GraphQLError ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  const onVerify = async (value?: string) => {
    if (!challenge) return;
    setError(null);
    setLoading(true);
    try {
      const payload = await verifyLoginOtp(challenge.token, value ?? code);
      if (payload.legacyLoginUrl) {
        window.location.href = payload.legacyLoginUrl;
      } else {
        router.push("/dashboard/get-started");
      }
    } catch (err) {
      setError(err instanceof GraphQLError ? err.message : "Invalid code.");
      setLoading(false);
    }
  };

  if (challenge) {
    return (
      <Card>
        <CardBody className="space-y-5">
          <div>
            <CardTitle>Verify it&apos;s you</CardTitle>
            <CardDescription>
              We sent a 6-digit code to {challenge.target ?? "your email"}.
            </CardDescription>
          </div>
          {error && <Alert tone="error">{error}</Alert>}
          <OtpInput value={code} onChange={setCode} onComplete={(v) => onVerify(v)} error={!!error} />
          <Button fullWidth loading={loading} onClick={() => onVerify()} disabled={code.length < 6}>
            Verify &amp; sign in
          </Button>
          <button
            type="button"
            onClick={() => { setChallenge(null); setCode(""); setError(null); }}
            className="w-full text-center text-sm text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            ← Back to sign in
          </button>
        </CardBody>
      </Card>
    );
  }

  return (
    <Card>
      <CardBody className="space-y-5">
        <div>
          <CardTitle>Welcome back</CardTitle>
          <CardDescription>Sign in to your YallahSell account.</CardDescription>
        </div>

        {error && <Alert tone="error">{error}</Alert>}

        <form onSubmit={onSubmit} className="space-y-4">
          <Input
            label="Email or phone"
            placeholder="you@example.com"
            autoComplete="username"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            required
          />
          <Input
            label="Password"
            type={showPw ? "text" : "password"}
            placeholder="••••••••"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            rightSlot={
              <PasswordToggle visible={showPw} onToggle={() => setShowPw((s) => !s)} />
            }
          />
          <div className="flex items-center justify-between">
            <Checkbox label="Remember me" defaultChecked />
            <Link href={`/forgot-password${codeSuffix}`} className="text-sm font-medium text-primary-600 hover:underline dark:text-primary-300">
              Forgot password?
            </Link>
          </div>
          <Button type="submit" fullWidth loading={loading}>
            Sign in
          </Button>
        </form>

        <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
          <span className="h-px flex-1 bg-[var(--border)]" />
          OR
          <span className="h-px flex-1 bg-[var(--border)]" />
        </div>

        <Script
          src="https://accounts.google.com/gsi/client"
          strategy="afterInteractive"
          onReady={() => setGsiReady(true)}
        />
        <div className="relative">
        <Button
          type="button"
          variant="outline"
          fullWidth
          className="pointer-events-none"
          tabIndex={-1}
          onClick={() => {
            if (!googleClientId) setError("Google sign-in isn't configured yet (no client ID).");
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
            <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.7v3h3.9c2.3-2.1 3.5-5.2 3.5-8.9Z" />
            <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z" />
            <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1Z" />
            <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9Z" />
          </svg>
          Continue with Google
        </Button>
        {/* Real GIS button, invisible, covering our styled one. */}
        <div
          ref={gsiButtonHostRef}
          className="absolute inset-0 flex items-center justify-center overflow-hidden opacity-[0.01]"
        />
        </div>

        <p className="text-center text-sm text-[var(--text-muted)]">
          New to YallahSell?{" "}
          <Link href={`/register${codeSuffix}`} className="font-semibold text-primary-600 hover:underline dark:text-primary-300">
            Create an account
          </Link>
        </p>
      </CardBody>
    </Card>
  );
}
