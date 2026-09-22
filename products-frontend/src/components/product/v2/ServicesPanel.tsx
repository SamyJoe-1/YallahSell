"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { submitServiceRequest } from "@/lib/catalog";
import { Tooltip, useTooltip } from "./Tooltip";

/** Account manager for wholesale enquiries. */
export const MANAGER_PHONE = "+(966) 57 047 3343";
const MANAGER_WA = "966570473343";

/**
 * "Services" tab — wholesale pricing, and the form that turns interest into a
 * lead. Rendered as blocks INSIDE the deal sheet, so switching tabs swaps the
 * sheet's contents rather than swapping one card stack for another.
 *
 * v1 opened this with a full-bleed brand-gradient slab. That was the same
 * mistake as the old price card — a block of colour doing a job that type and
 * one accent mark do better — so the offer is now a quiet block with an accent
 * wash, and the ONLY saturated element left is the WhatsApp button, which earns
 * it: it is the primary action and its colour is not ours to restyle.
 *
 * SHAPE. The offer comes first and the form second, because the visitor has to
 * want something before being asked for their number. WhatsApp is the primary
 * action (this audience closes deals on it, not by email) and the form is the
 * fallback for anyone who would rather be called back.
 *
 * AUTOFILL. If the visitor already has a session, name/phone/email arrive
 * pre-filled and the form collapses to "pick your services and send". The
 * lookup is best-effort and non-blocking: the catalog is a public subdomain and
 * the session cookie may or may not be scoped to reach it, so a miss is normal
 * and silent — the fields simply stay empty. Nothing on this panel waits for
 * it, and no error is ever shown for a visitor who is legitimately a guest.
 *
 * The USER ID IS NEVER SENT. The mutation reads it from the request context
 * server-side; a client-supplied id on an unauthenticated endpoint would let
 * anyone file leads under someone else's account.
 */
export function ServicesPanel({
  productSlug,
  countryCode,
}: {
  productSlug: string;
  countryCode: string;
}) {
  const { t, locale } = useI18n();

  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [logistics, setLogistics] = React.useState(true);
  const [callcenter, setCallcenter] = React.useState(true);
  const [state, setState] = React.useState<
    "idle" | "sending" | "done" | "error"
  >("idle");
  const [error, setError] = React.useState<string | null>(null);

  // Best-effort session probe. Aborted on unmount so a slow/absent auth service
  // can never keep a handle alive behind a closed tab.
  React.useEffect(() => {
    const ac = new AbortController();
    (async () => {
      try {
        const res = await fetch("/graphql", {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "include",
          signal: ac.signal,
          body: JSON.stringify({
            query: "{ me { firstName lastName email phone } }",
          }),
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          data?: {
            me?: {
              firstName?: string;
              lastName?: string;
              email?: string;
              phone?: string;
            } | null;
          };
        };
        const me = json.data?.me;
        if (!me) return;
        setName([me.firstName, me.lastName].filter(Boolean).join(" ").trim());
        if (me.phone) setPhone(me.phone);
        if (me.email) setEmail(me.email);
      } catch {
        // Guest, cookie not in scope, or auth unreachable. All three are the
        // same thing from here: an empty form, which already works.
      }
    })();
    return () => ac.abort();
  }, []);

  const bothChecked = logistics && callcenter;
  const noneChecked = !logistics && !callcenter;

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (noneChecked || state === "sending") return;
    setState("sending");
    setError(null);
    try {
      await submitServiceRequest({
        name,
        phone,
        email: email.trim() || undefined,
        wantsLogistics: logistics,
        wantsCallcenter: callcenter,
        productSlug,
        countryCode,
        locale,
      });
      setState("done");
    } catch (err) {
      setState("error");
      setError(err instanceof Error ? err.message : "Unknown error");
    }
  };

  return (
    <>
      {/* ── The offer ── */}
      <div className="bg-[color-mix(in_srgb,var(--color-accent-500)_7%,transparent)] px-3.5 py-3">
        <h2 className="text-[16px] font-extrabold leading-tight text-[var(--text-heading)]">
          {t("services.title")}
        </h2>
        <p className="mt-1 max-w-[56ch] text-[12px] leading-relaxed text-[var(--text-body)]">
          <HighlightDiscount text={t("services.body")} />{" "}
          <a
            href={`tel:${MANAGER_PHONE.replace(/\s/g, "")}`}
            dir="ltr"
            className="whitespace-nowrap font-bold text-[var(--brand)] underline decoration-[var(--brand)]/40 underline-offset-2 hover:decoration-[var(--brand)]"
          >
            {MANAGER_PHONE}
          </a>
        </p>
        <a
          href={`https://wa.me/${MANAGER_WA}?text=${encodeURIComponent(
            t("services.waPrefill", { product: productSlug }),
          )}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2.5 inline-flex items-center gap-2 rounded-[var(--radius-xs)] bg-[#25D366] px-3.5 py-2 text-[12.5px] font-bold text-white shadow-[var(--shadow-xs)] transition hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
        >
          <svg
            viewBox="0 0 24 24"
            fill="currentColor"
            className="h-4 w-4"
            aria-hidden="true"
          >
            <path d="M12.04 2c-5.5 0-9.96 4.46-9.96 9.96 0 1.76.46 3.45 1.34 4.95L2 22l5.2-1.36a9.9 9.9 0 0 0 4.84 1.24h.01c5.5 0 9.96-4.46 9.96-9.96S17.54 2 12.04 2Zm5.83 14.06c-.24.68-1.4 1.31-1.94 1.36-.5.05-.96.23-3.23-.67-2.72-1.07-4.44-3.85-4.57-4.03-.13-.18-1.09-1.45-1.09-2.76 0-1.31.69-1.96.93-2.23.24-.27.53-.34.7-.34h.5c.16 0 .38-.06.59.45l.81 1.96c.07.14.11.3.02.48-.09.18-.13.29-.27.45l-.4.46c-.13.13-.27.28-.12.55.15.27.66 1.09 1.42 1.77.97.87 1.79 1.14 2.06 1.27.27.14.42.11.58-.07l.83-.96c.19-.23.35-.18.58-.11l1.66.79c.24.11.4.17.46.27.06.09.06.55-.18 1.23Z" />
          </svg>
          {t("services.whatsapp")}
        </a>
      </div>

      {/* ── The form ── */}
      <div className="px-3.5 py-3">
        {state === "done" ? (
          <div className="py-5 text-center">
            <div className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-[color-mix(in_srgb,var(--color-success)_16%,transparent)] text-[var(--color-success)]">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path d="m5 13 4 4L19 7" />
              </svg>
            </div>
            <p className="mt-2.5 text-[13.5px] font-bold text-[var(--text-heading)]">
              {t("services.sentTitle")}
            </p>
            <p className="mt-1 text-[12px] text-[var(--text-body)]">
              {t("services.sentBody")}
            </p>
          </div>
        ) : (
          <form
            onSubmit={onSubmit}
            aria-label={t("services.formTitle")}
            className="flex flex-col gap-2.5"
            noValidate
          >
            {/* Services. "Full Operation" is a LABEL for both-checked, not a
                third option — the backend stores two booleans. */}
            <fieldset className="flex flex-col gap-1.5">
              <legend className="pb-1 text-[9.5px] font-bold uppercase tracking-[0.1em] text-[var(--text-faint)]">
                {t("services.pick")}
              </legend>
              <div className="flex flex-wrap gap-1.5">
                <Toggle
                  checked={callcenter}
                  onChange={setCallcenter}
                  label={t("services.callcenter")}
                  hint={t("services.callcenterHint")}
                />
                <Toggle
                  checked={logistics}
                  onChange={setLogistics}
                  label={t("services.logistics")}
                  hint={t("services.logisticsHint")}
                />
              </div>
              <p
                className={cn(
                  "text-[11px] font-semibold transition-colors",
                  noneChecked
                    ? "text-[var(--color-danger)]"
                    : bothChecked
                      ? "text-[var(--brand)]"
                      : "text-[var(--text-body)]/70",
                )}
              >
                {noneChecked
                  ? t("services.pickOne")
                  : bothChecked
                    ? `★ ${t("services.fullOperation")}`
                    : t("services.single")}
              </p>
            </fieldset>

            <div className="grid gap-2 sm:grid-cols-2">
              <Input
                label={t("services.name")}
                value={name}
                onChange={setName}
                required
                autoComplete="name"
              />
              <Input
                label={t("services.phone")}
                value={phone}
                onChange={setPhone}
                required
                type="tel"
                autoComplete="tel"
                dir="ltr"
              />
              <div className="sm:col-span-2">
                <Input
                  label={`${t("services.email")} ${t("services.optional")}`}
                  value={email}
                  onChange={setEmail}
                  type="email"
                  autoComplete="email"
                  dir="ltr"
                />
              </div>
            </div>

            {state === "error" && (
              <p
                role="alert"
                className="text-[11.5px] font-semibold text-[var(--color-danger)]"
              >
                {t("services.failed")}
                {error ? ` (${error})` : ""}
              </p>
            )}

            <button
              type="submit"
              disabled={noneChecked || state === "sending"}
              className="mt-0.5 rounded-[var(--radius-xs)] bg-[image:var(--brand-grad)] px-4 py-2 text-[12.5px] font-bold text-[var(--text-on-brand)] shadow-[var(--shadow-xs)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
            >
              {state === "sending" ? t("services.sending") : t("services.send")}
            </button>
          </form>
        )}
      </div>
    </>
  );
}

/**
 * Renders the offer body with any percentage token (e.g. "40%") lifted into a
 * pulsing accent badge. Splitting on a regex keeps this locale-agnostic — the
 * number sits in the same place in en/ar/ru — with no separate copy to drift.
 */
function HighlightDiscount({ text }: { text: string }) {
  const parts = text.split(/(\d+%)/g);
  return (
    <>
      {parts.map((part, i) =>
        /^\d+%$/.test(part) ? (
          <span
            key={i}
            className="cs-discount-pop mx-0.5 inline-block rounded-[4px] bg-[var(--color-accent-400)] px-1.5 py-0.5 font-extrabold text-[var(--color-accent-950)]"
          >
            {part}
          </span>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}

/**
 * A switch that reveals its own one-line description as a styled tooltip.
 *
 * The tip opens on hover AND on keyboard focus — and because a tap on a touch
 * device focuses the button, the same description surfaces on mobile without a
 * hover event ever firing. The bubble is portalled (see Tooltip.tsx) so it
 * overlays the page instead of being clipped by the sheet, and it is
 * `pointer-events-none` so it can never sit between the finger and the switch
 * it explains.
 */
function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint: string;
}) {
  const { ref, open, triggerProps } = useTooltip<HTMLButtonElement>();

  return (
    <span className="relative inline-flex">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={`${label} — ${hint}`}
        onClick={() => onChange(!checked)}
        {...triggerProps}
        /* Same shape as the market chips — one selection control on this page,
           not two. The outlined variant read as disabled next to real data. */
        className={cn(
          "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[12.5px] font-bold transition",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
          checked
            ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--text-on-brand)] shadow-[var(--shadow-xs)]"
            : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] hover:border-[var(--border-strong)]",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "grid h-4 w-4 place-items-center rounded-full border-2 transition",
            checked ? "border-white/80 bg-white/25" : "border-[var(--border-strong)]",
          )}
        >
          {checked && (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-2.5 w-2.5"
            >
              <path d="m5 13 4 4L19 7" />
            </svg>
          )}
        </span>
        {label}
      </button>
      <Tooltip open={open} anchorRef={ref} text={hint} placement="top" />
    </span>
  );
}

function Input({
  label,
  value,
  onChange,
  required,
  type = "text",
  autoComplete,
  dir,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  type?: string;
  autoComplete?: string;
  dir?: "ltr" | "rtl";
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-[0.1em] text-[var(--text-faint)]">
        {label}
      </span>
      <input
        type={type}
        value={value}
        required={required}
        dir={dir}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-[var(--radius-xs)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-[12.5px] text-[var(--text-heading)] outline-none transition focus:border-[var(--brand)] focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--brand)_28%,transparent)]"
      />
    </label>
  );
}
