"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import type { DialCode } from "@/lib/api/geo";

/**
 * The phone field: ONE control, two values.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY IT IS ONE GROUP AND NOT TWO INPUTS SIDE BY SIDE
 * ═════════════════════════════════════════════════════════════════════════════
 * A country code and a subscriber number are not two facts, they are one
 * telephone. Rendered as two separate bordered fields they get filled
 * independently — the agent pastes a Kuwaiti number into the number half and
 * leaves +966 sitting in the other, and the parcel is dispatched to the wrong
 * country. Fused into a single bordered group with one focus ring, the code
 * reads as a prefix OF the number, which is what it is.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE PICKER SHOWS A FLAG AND A CODE. NOTHING ELSE
 * ═════════════════════════════════════════════════════════════════════════════
 * "+966" beside a Saudi flag is unambiguous in about 80px. Adding the country
 * name pushes the number itself into a third of the field's width, on the
 * densest screen in the dashboard, to restate what the flag already said.
 *
 * A native `<select>` is deliberately not used: it cannot render the flag, and
 * its popup cannot be styled to match the rest of the form. Nine options do not
 * need search — the whole list fits on screen at once — so the custom menu
 * stays a menu and not a combobox.
 */
export function PhoneField({
  code,
  phone,
  codes,
  disabled,
  onCodeChange,
  onPhoneChange,
}: {
  code: string;
  phone: string;
  codes: DialCode[];
  disabled?: boolean;
  onCodeChange: (code: string) => void;
  /** Raw input — the parent normalises a pasted prefix, the server decides. */
  onPhoneChange: (raw: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const wrap = React.useRef<HTMLDivElement | null>(null);

  // Close on an outside click or Escape. Pointerdown rather than click so the
  // menu is gone before the field it overlaps receives focus.
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent): void => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const selected = codes.find((c) => c.phoneCode === code) ?? null;

  return (
    <div ref={wrap} className="relative" dir="ltr">
      <div
        className={cn(
          "flex h-10 w-full items-stretch overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)]",
          // ONE ring for the whole group — the visual proof that this is a
          // single control.
          "transition focus-within:border-primary-500 focus-within:ring-2 focus-within:ring-[var(--ring)]/30",
          disabled && "bg-[var(--surface-muted)]",
        )}
      >
        <button
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className={cn(
            "flex shrink-0 items-center gap-1.5 border-e border-[var(--border)] px-2.5 text-sm font-semibold text-[var(--text)]",
            "outline-none transition hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:text-[var(--text-muted)]",
          )}
        >
          {selected?.flagSvg && (
            // A 16px static SVG from /public; next/image adds a loader round
            // trip and a layout wrapper for a flag this small.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={selected.flagSvg}
              alt=""
              width={18}
              height={13}
              className="rounded-[2px]"
            />
          )}
          <span className="tabular-nums">+{code || "—"}</span>
          <svg
            viewBox="0 0 24 24"
            className="h-3 w-3 opacity-60"
            fill="none"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2.5" />
          </svg>
        </button>

        <input
          value={phone}
          disabled={disabled}
          inputMode="tel"
          autoComplete="tel-national"
          onChange={(e) => onPhoneChange(e.target.value)}
          className="min-w-0 flex-1 bg-transparent px-3 text-sm tabular-nums text-[var(--text)] outline-none disabled:cursor-not-allowed disabled:text-[var(--text-muted)]"
        />
      </div>

      {open && (
        <ul
          role="listbox"
          className="absolute z-30 mt-1 max-h-64 w-40 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-1 shadow-lg"
        >
          {codes.map((c) => {
            const on = c.phoneCode === code;
            return (
              <li key={c.countryId}>
                <button
                  type="button"
                  role="option"
                  aria-selected={on}
                  // The country NAME is the tooltip, not the label: it settles
                  // the rare "which +97x is this?" without spending width on
                  // every row.
                  title={c.nameEn}
                  onClick={() => {
                    onCodeChange(c.phoneCode);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-[var(--radius-xs)] px-2.5 py-2 text-sm",
                    on
                      ? "bg-primary-600 text-white"
                      : "text-[var(--text)] hover:bg-[var(--surface-muted)]",
                  )}
                >
                  {c.flagSvg && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={c.flagSvg}
                      alt=""
                      width={18}
                      height={13}
                      className="rounded-[2px]"
                    />
                  )}
                  <span className="font-semibold tabular-nums">
                    +{c.phoneCode}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
