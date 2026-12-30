"use client";

import * as React from "react";
import { fieldClass, LocaleTabs, type FieldLocale } from "./Field";
import { Select, type SelectOption } from "@/components/ui/Select";

/**
 * A minimal rich-text control, drop-in for `LocalizedField multiline`.
 *
 * Same `{ar,en,ru}` value/onChange contract and the same tabbed-locale
 * layout `LocalizedField` uses (one locale visible at a time, a dot per tab
 * showing filled/error state) — this exists only to upgrade the description
 * textarea to formatted text, not to become a second field pattern. The
 * switcher is literally `LocaleTabs` from `Field.tsx`, so the two controls
 * cannot drift apart.
 *
 * `document.execCommand` is deprecated but does exactly what this scope
 * needs without adding a dependency, and every editable div here is small and
 * admin-only, not a public surface.
 *
 * THE TOOLBAR IS A CLOSED SET: bold, italic, underline, headings H1–H6,
 * bullet list, numbered list, link, text colour, highlight colour,
 * superscript, subscript. Colours run through `styleWithCSS` so the output is
 * `<span style="color:…">` / `<span style="background-color:…">` — exactly
 * what the server-side sanitiser allows. Anything emitting a tag outside that
 * set would be stripped on save, so it is not offered.
 *
 * PROP-SYNC RULE: each locale's div gets its OWN ref and its OWN sync
 * effect (`LocaleEditable` below) — the div's `innerHTML` is written from
 * `value` only when it actually differs from what THIS component last wrote
 * (an external change, e.g. `load()` after a save), never on every
 * keystroke, or the cursor would jump to the end on every character typed.
 */

export interface RichTextFieldProps {
  label: string;
  value: { ar: string; en: string; ru: string };
  onChange: (v: { ar: string; en: string; ru: string }) => void;
  errors?: { ar?: string | null; en?: string | null; ru?: string | null };
  required?: boolean;
}

const BLOCKS: SelectOption[] = [
  { value: "p", label: "Paragraph" },
  { value: "h1", label: "Heading 1" },
  { value: "h2", label: "Heading 2" },
  { value: "h3", label: "Heading 3" },
  { value: "h4", label: "Heading 4" },
  { value: "h5", label: "Heading 5" },
  { value: "h6", label: "Heading 6" },
];

function ToolbarButton({
  label,
  onCommand,
  children,
}: {
  label: string;
  onCommand: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      // Prevent-default on mousedown, not click: click fires AFTER the
      // browser would already have moved focus away from the editable div,
      // which is what execCommand needs to still be focused on.
      onMouseDown={(e) => {
        e.preventDefault();
        onCommand();
      }}
      className="inline-flex h-8 min-w-8 items-center justify-center rounded-[var(--radius-sm)] px-1.5 text-sm font-semibold text-[var(--text-body)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text-strong)]"
    >
      {children}
    </button>
  );
}

/**
 * A colour trigger. The `<input type="color">` IS the button — it is layered
 * transparently over the icon so the native picker opens from the control the
 * user clicked, with no second click to reach it.
 */
function ColorButton({
  label,
  value,
  onPick,
  children,
}: {
  label: string;
  value: string;
  onPick: (hex: string) => void;
  children: React.ReactNode;
}) {
  return (
    <span className="relative inline-flex h-8 min-w-8 items-center justify-center rounded-[var(--radius-sm)] px-1.5 text-sm font-semibold text-[var(--text-body)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text-strong)]">
      {children}
      <input
        type="color"
        title={label}
        aria-label={label}
        value={value}
        onChange={(e) => onPick(e.target.value)}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
    </span>
  );
}

/**
 * One locale's editable surface. Owns its own ref and its own "did the
 * outside world change this" effect — isolated per instance so the sync
 * logic never has to reason about the other two locales.
 */
const LocaleEditable = React.forwardRef<
  HTMLDivElement,
  {
    locale: FieldLocale;
    value: string;
    visible: boolean;
    onInput: (html: string) => void;
  }
>(function LocaleEditable({ locale, value, visible, onInput }, forwardedRef) {
  const innerRef = React.useRef<HTMLDivElement | null>(null);
  const lastPushed = React.useRef("");

  React.useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    if (value !== lastPushed.current && el.innerHTML !== value) {
      el.innerHTML = value;
    }
    lastPushed.current = value;
  }, [value]);

  return (
    <div
      ref={(el) => {
        innerRef.current = el;
        if (typeof forwardedRef === "function") forwardedRef(el);
        else if (forwardedRef) forwardedRef.current = el;
      }}
      contentEditable
      dir={locale === "ar" ? "rtl" : "ltr"}
      suppressContentEditableWarning
      onInput={(e) => onInput(e.currentTarget.innerHTML)}
      // Pasted HTML keeps its own `<pre>` / `white-space: nowrap`, which would
      // run the text out of the box, so wrapping is forced on every child.
      className={`min-h-24 px-3 py-2 text-sm text-[var(--text-strong)] outline-none [overflow-wrap:anywhere] [&_*]:max-w-full [&_*]:whitespace-pre-wrap! ${
        visible ? "" : "hidden"
      }`}
    />
  );
});

export function RichTextField({
  label,
  value,
  onChange,
  errors,
  required,
}: RichTextFieldProps) {
  const [tab, setTab] = React.useState<FieldLocale>("en");
  const [textColor, setTextColor] = React.useState("#111111");
  const [highlight, setHighlight] = React.useState("#ffff00");
  const enRef = React.useRef<HTMLDivElement | null>(null);
  const arRef = React.useRef<HTMLDivElement | null>(null);
  const ruRef = React.useRef<HTMLDivElement | null>(null);
  const activeRef = tab === "en" ? enRef : tab === "ar" ? arRef : ruRef;

  const exec = (command: string, arg?: string): void => {
    const el = activeRef.current;
    el?.focus();
    document.execCommand(command, false, arg);
    onChange({ ...value, [tab]: el?.innerHTML ?? value[tab] });
  };

  /**
   * Colour commands only: `styleWithCSS` ON so the output is
   * `<span style="color:…">` rather than `<font color>` (which the server
   * sanitiser strips), then immediately OFF again.
   *
   * The reset is load-bearing, not tidiness. `styleWithCSS` is global to the
   * document, so leaving it on makes the NEXT bold/italic/underline emit
   * `<span style="font-weight:bold">` instead of `<b>` — and the sanitiser
   * allows `style` on a span for colour only, so that formatting is silently
   * dropped on save. Colour once, then bold, and the bold vanishes.
   */
  const execStyled = (command: string, arg: string): void => {
    document.execCommand("styleWithCSS", false, "true");
    exec(command, arg);
    document.execCommand("styleWithCSS", false, "false");
  };

  const link = (): void => {
    const url = window.prompt("Link URL");
    if (url) exec("createLink", url);
  };

  return (
    <div className="flex flex-col gap-1.5 sm:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
          {label}
          {required && <span className="ml-0.5 text-danger">*</span>}
          {tab === "ru" && (
            // Same rule as the title: an empty Russian description is stored as
            // the English one, so the tab says so rather than looking unfinished.
            <span className="ms-2 font-normal normal-case text-[var(--text-muted)]">
              optional — leave empty to use EN
            </span>
          )}
        </span>
        <LocaleTabs
          value={tab}
          onChange={setTab}
          filled={(l) => value[l].replace(/<[^>]*>/g, "").trim().length > 0}
          errored={(l) => Boolean(errors?.[l])}
        />
      </div>

      <div className={`${fieldClass} h-auto p-0`}>
        <div className="flex flex-wrap items-center gap-0.5 border-b border-[var(--border)] px-1.5 py-1">
          <ToolbarButton label="Bold" onCommand={() => exec("bold")}>
            <strong>B</strong>
          </ToolbarButton>
          <ToolbarButton label="Italic" onCommand={() => exec("italic")}>
            <em>I</em>
          </ToolbarButton>
          <ToolbarButton label="Underline" onCommand={() => exec("underline")}>
            <span className="underline">U</span>
          </ToolbarButton>

          {/* The select takes focus while it is open (it has to — it is
              type-to-filter). `exec` re-focuses the editable div before running
              the command, and the browser keeps the contenteditable's selection
              across that round trip — the same mechanism the link button has
              always relied on through `window.prompt`. */}
          <div className="w-40">
            <Select
              aria-label="Heading level"
              placeholder="Heading"
              options={BLOCKS}
              value={null}
              onChange={(opt: SelectOption | null) => {
                if (opt) exec("formatBlock", `<${opt.value}>`);
              }}
            />
          </div>

          <ToolbarButton
            label="Bullet list"
            onCommand={() => exec("insertUnorderedList")}
          >
            •
          </ToolbarButton>
          <ToolbarButton
            label="Numbered list"
            onCommand={() => exec("insertOrderedList")}
          >
            1.
          </ToolbarButton>
          <ToolbarButton label="Hyperlink" onCommand={link}>
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.5 1.5" />
              <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.5-1.5" />
            </svg>
          </ToolbarButton>

          <ColorButton
            label="Text colour"
            value={textColor}
            onPick={(hex) => {
              setTextColor(hex);
              execStyled("foreColor", hex);
            }}
          >
            <span className="flex flex-col items-center leading-none">
              <span className="text-[11px] font-bold">A</span>
              <span
                aria-hidden
                className="mt-0.5 h-1 w-4 rounded-full"
                style={{ backgroundColor: textColor }}
              />
            </span>
          </ColorButton>
          <ColorButton
            label="Highlight colour"
            value={highlight}
            onPick={(hex) => {
              setHighlight(hex);
              execStyled("hiliteColor", hex);
            }}
          >
            <span className="flex flex-col items-center leading-none">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m15 5 4 4-8 8H7v-4l8-8Z" />
                <path d="M4 21h16" />
              </svg>
              <span
                aria-hidden
                className="mt-0.5 h-1 w-4 rounded-full"
                style={{ backgroundColor: highlight }}
              />
            </span>
          </ColorButton>

          <ToolbarButton label="Superscript" onCommand={() => exec("superscript")}>
            x<sup>2</sup>
          </ToolbarButton>
          <ToolbarButton label="Subscript" onCommand={() => exec("subscript")}>
            x<sub>2</sub>
          </ToolbarButton>
        </div>
        <LocaleEditable
          ref={enRef}
          locale="en"
          value={value.en}
          visible={tab === "en"}
          onInput={(html) => onChange({ ...value, en: html })}
        />
        <LocaleEditable
          ref={arRef}
          locale="ar"
          value={value.ar}
          visible={tab === "ar"}
          onInput={(html) => onChange({ ...value, ar: html })}
        />
        <LocaleEditable
          ref={ruRef}
          locale="ru"
          value={value.ru}
          visible={tab === "ru"}
          onInput={(html) => onChange({ ...value, ru: html })}
        />
      </div>

      {/* sr-only, like every other field: the visible signal is the outline on
          the editor, the spoken one is the form's toast. */}
      {errors?.[tab] && (
        <span role="alert" className="sr-only">
          {errors[tab]}
        </span>
      )}
    </div>
  );
}
