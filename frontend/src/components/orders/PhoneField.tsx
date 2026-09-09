"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import type { DialCode } from "@/lib/api/geo";
import { toFlagEmoji } from "@/lib/world-dial-codes";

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
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE MENU IS PORTALLED, AND ITS POSITION IS COMPUTED, NOT CSS
 * ═════════════════════════════════════════════════════════════════════════════
 * An earlier version positioned the list with plain `absolute` CSS relative to
 * the control. That reads correctly in isolation and is wrong the moment this
 * field sits inside ANY scrollable ancestor — a form panel, a modal body — with
 * the control near the bottom of the visible area: `position: absolute` is
 * clipped by the nearest ancestor with `overflow` set to anything but
 * `visible`, so the last few country codes render behind the ancestor's own
 * edge instead of on top of the page. Exactly the same failure the shared
 * `<Select>` wrapper fixes with `menuPortalTarget={document.body}`.
 *
 * The fix here is the same idea, built by hand because this is a bespoke
 * listbox and not react-select: on open, the control's own
 * `getBoundingClientRect()` is measured and the menu is rendered via a PORTAL
 * to `<body>` with `position: fixed` at that rectangle — clipped by nothing,
 * because it is no longer a descendant of anything that scrolls. It opens
 * DOWNWARD by default and flips to open UPWARD when the viewport does not have
 * room below but does above, the ordinary combobox rule. Reflowed on scroll and
 * resize while open (`capture: true` on the scroll listener, because a scroll
 * event on an inner panel does not bubble to `window` — it only reaches a
 * capturing listener on an ancestor).
 */
export function PhoneField({
  code,
  phone,
  codes,
  disabled,
  showCountryName = false,
  onCodeChange,
  onPhoneChange,
}: {
  code: string;
  phone: string;
  codes: DialCode[];
  disabled?: boolean;
  /**
   * When true the dropdown rows show "+966 Saudi Arabia" instead of just "+966".
   * Also enables a search input when the list has more than 12 entries.
   * Used by the sign-up form which carries all world countries.
   */
  showCountryName?: boolean;
  onCodeChange: (code: string) => void;
  /** Raw input — the parent normalises a pasted prefix, the server decides. */
  onPhoneChange: (raw: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const wrap = React.useRef<HTMLDivElement | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);
  const searchRef = React.useRef<HTMLInputElement | null>(null);

  const searchable = showCountryName && codes.length > 12;

  const filteredCodes = React.useMemo(() => {
    if (!searchable || !search.trim()) return codes;
    const q = search.trim().toLowerCase();
    return codes.filter(
      (c) =>
        c.nameEn.toLowerCase().includes(q) ||
        c.phoneCode.includes(q) ||
        c.code.toLowerCase().includes(q),
    );
  }, [codes, search, searchable]);

  /** Where the portalled menu renders, in viewport (`fixed`) coordinates. */
  const [menu, setMenu] = React.useState<{
    left: number;
    width: number;
    /** `position: fixed` reads from the TOP always — flipping means moving
     *  this to the control's top edge minus the menu's own height, not
     *  swapping to a `bottom` property (which `fixed` still measures from the
     *  viewport's bottom, not the control). */
    top: number;
    maxHeight: number;
  } | null>(null);

  // Portalled only once mounted — SSR has no `document.body` to portal into,
  // and the very first client render must match the server's markup or React
  // discards the subtree and repaints it, which is its own source of a
  // one-frame flash.
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  const MENU_MAX = 256; // max-h-64
  const GAP = 4; // mt-1, kept as a real number so the flip math can use it

  /** Recompute the menu's fixed-position rectangle from the control's own. */
  const reposition = React.useCallback(() => {
    const el = wrap.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - GAP;
    const spaceAbove = rect.top - GAP;

    // Prefer below — it's where a dropdown is expected. Flip only when below
    // is cramped AND above genuinely has more room, so a control near the
    // vertical middle of the screen doesn't flip for a few missing pixels.
    const openUp = spaceBelow < MENU_MAX && spaceAbove > spaceBelow;
    const maxHeight = Math.max(
      120, // below this the list stops being useful as a list at all
      Math.min(MENU_MAX, openUp ? spaceAbove : spaceBelow),
    );

    setMenu({
      left: rect.left,
      // 160px for the compact flag+code picker (9 countries, dashboard).
      // 280px when country names are shown (world list, sign-up form).
      width: showCountryName ? 280 : 160,
      top: openUp ? rect.top - GAP - maxHeight : rect.bottom + GAP,
      maxHeight,
    });
  }, []);

  React.useEffect(() => {
    if (!open) {
      setSearch("");
      return;
    }
    reposition();
    if (searchable) {
      // Give the portal a tick to mount before focusing.
      setTimeout(() => searchRef.current?.focus(), 0);
    }

    // Close on an outside click or Escape. Pointerdown rather than click so
    // the menu is gone before the field it overlaps receives focus.
    const onDown = (e: PointerEvent): void => {
      const target = e.target as Node;
      // The menu is now a SIBLING of `wrap` in the DOM (portalled to body),
      // not a descendant, so "outside" has to mean outside BOTH.
      if (wrap.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setOpen(false);
    };
    // `capture: true` on scroll: a scroll event fired on an inner scrollable
    // panel does not BUBBLE to window, but it does reach a capturing listener
    // on an ancestor — this is the one reliable way to hear "something under
    // me scrolled" without knowing which ancestor is the scroller.
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, reposition]);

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

      {open &&
        mounted &&
        menu &&
        createPortal(
          <div
            ref={menuRef}
            className="fixed z-[60] flex flex-col rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] shadow-lg"
            style={{
              left: menu.left,
              top: menu.top,
              width: menu.width,
              maxHeight: menu.maxHeight,
            }}
          >
            {searchable && (
              <div className="border-b border-[var(--border)] px-2 py-1.5">
                <input
                  ref={searchRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search country or code…"
                  className="w-full rounded-[var(--radius-xs)] bg-[var(--surface-muted)] px-2.5 py-1.5 text-sm text-[var(--text)] outline-none placeholder:text-[var(--text-muted)]"
                />
              </div>
            )}
            <ul
              role="listbox"
              className="min-h-0 flex-1 overflow-y-auto p-1"
            >
              {filteredCodes.length === 0 && (
                <li className="px-3 py-2 text-sm text-[var(--text-muted)]">No results</li>
              )}
              {filteredCodes.map((c, idx) => {
                const on = c.phoneCode === code;
                // Use SVG flag when available, emoji otherwise
                const flagEl = c.flagSvg ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={c.flagSvg} alt="" width={18} height={13} className="shrink-0 rounded-[2px]" />
                ) : (
                  <span className="shrink-0 text-base leading-none" aria-hidden="true">
                    {toFlagEmoji(c.code)}
                  </span>
                );
                return (
                  <li key={`${c.code}-${idx}`}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={on}
                      title={showCountryName ? undefined : c.nameEn}
                      onClick={() => {
                        onCodeChange(c.phoneCode);
                        setOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-[var(--radius-xs)] px-2.5 py-1.5 text-sm",
                        on
                          ? "bg-primary-600 text-white"
                          : "text-[var(--text)] hover:bg-[var(--surface-muted)]",
                      )}
                    >
                      {flagEl}
                      <span className="font-semibold tabular-nums shrink-0">
                        +{c.phoneCode}
                      </span>
                      {showCountryName && (
                        <span className="truncate text-xs opacity-80">{c.nameEn}</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>,
          document.body,
        )}
    </div>
  );
}
