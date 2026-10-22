"use client";

import * as React from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import type { MessageKey } from "@/lib/i18n";
import { THEMES, type ThemePreset } from "./themes";

/**
 * 087 — the theme gallery: one card per theme with a drawn thumbnail (header
 * shape, hero, card style, footer — in the theme's own colours, so the
 * choice reads at a glance without screenshots), its name and one line on
 * what it looks like.
 */
export function ThemePicker({
  value,
  saved,
  onPick,
  t,
}: {
  value: string;
  /** The theme the live store uses — badged "Current". */
  saved: string;
  onPick: (theme: ThemePreset) => void;
  t: (k: MessageKey) => string;
}) {
  return (
    <div role="radiogroup" aria-label={t("hub.theme.title")} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {THEMES.map((th) => {
        const on = th.id === value;
        return (
          <button
            key={th.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onPick(th)}
            className={cn(
              "group flex flex-col overflow-hidden rounded-[var(--radius-lg)] border text-start transition",
              on
                ? "border-[var(--brand)] ring-2 ring-[var(--brand)]/30"
                : "border-[var(--border)] hover:border-[var(--text-muted)]",
            )}
          >
            <ThemeThumb theme={th} />
            <span className="flex items-start justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface)] p-3">
              <span className="min-w-0">
                <span className="flex items-center gap-2 text-sm font-semibold text-[var(--text-strong)]">
                  {t(`hub.theme.${th.id}` as MessageKey)}
                  {th.id === saved ? (
                    <span className="rounded-full bg-[var(--surface-muted)] px-1.5 text-[10px] font-medium leading-4 text-[var(--text-body)]">
                      {t("hub.theme.current")}
                    </span>
                  ) : null}
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-[var(--text-muted)]">{t(`hub.theme.${th.id}.desc` as MessageKey)}</span>
              </span>
              <span
                className={cn(
                  "mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border",
                  on ? "border-[var(--brand)] bg-[var(--brand)] text-white" : "border-[var(--border)]",
                )}
                aria-hidden
              >
                {on ? <Check className="h-3 w-3" /> : null}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** A 2:1 sketch of the theme's home page. Pure CSS boxes — no images. */
export function ThemeThumb({ theme }: { theme: ThemePreset }) {
  const p = theme.preview;
  const overlay = p.layout === "overlay";
  const bar = (
    <div
      className="flex h-[14px] items-center justify-between px-2"
      style={{ background: overlay ? "transparent" : p.header, color: p.headerInk }}
    >
      {p.layout === "search" ? (
        <>
          <span className="h-1.5 w-6 rounded-sm" style={{ background: p.headerInk, opacity: 0.8 }} />
          <span className="mx-2 h-2 flex-1 rounded-sm bg-white shadow-sm" />
          <span className="h-1.5 w-2 rounded-sm" style={{ background: p.headerInk, opacity: 0.6 }} />
        </>
      ) : (
        <>
          <span className="h-1.5 w-3 rounded-sm" style={{ background: p.headerInk, opacity: 0.6 }} />
          <span className="h-1.5 w-8 rounded-sm" style={{ background: p.headerInk, opacity: 0.85 }} />
          <span className="h-1.5 w-3 rounded-sm" style={{ background: p.headerInk, opacity: 0.6 }} />
        </>
      )}
    </div>
  );
  const nav =
    p.layout === "center" || p.layout === "search" || overlay ? (
      <div
        className={cn("flex h-[7px] items-center gap-1 px-2", p.layout === "search" ? "justify-start" : "justify-center")}
        style={{ background: overlay ? "transparent" : p.header }}
      >
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="h-[2px] w-3 rounded-sm" style={{ background: p.headerInk, opacity: 0.45 }} />
        ))}
      </div>
    ) : null;

  const card = (i: number) => (
    <span
      key={i}
      className="flex flex-1 flex-col gap-[2px] overflow-hidden"
      style={{
        borderRadius: p.card === "tile" ? 4 : 3,
        background: p.card === "tile" ? "transparent" : "#fff",
        border: p.card === "box" ? "1px solid rgba(0,0,0,.08)" : p.card === "outline" ? "0" : "0",
      }}
    >
      <span
        className="block aspect-square w-full"
        style={{ background: p.card === "tile" ? `${theme.brand}33` : "#eef0f3", borderRadius: p.card === "tile" ? 4 : 0 }}
      />
      <span className="mx-[2px] block h-[2px] rounded-sm bg-black/30" />
      <span
        className="m-[2px] block h-[4px] rounded-sm"
        style={
          p.card === "outline"
            ? { border: `1px solid ${theme.button}` }
            : { background: theme.button }
        }
      />
    </span>
  );

  return (
    <div className="relative aspect-[2/1] w-full overflow-hidden" style={{ background: p.page }}>
      {p.topbar ? <div className="h-[5px]" style={{ background: p.topbar }} /> : null}
      <div className={overlay ? "absolute inset-x-0 top-0 z-10" : ""}>
        {overlay ? <div className="h-[5px]" /> : null}
        {bar}
        {nav}
      </div>
      <div
        className={cn(p.hero === "inset" ? "mx-2 mt-1.5 rounded-[3px]" : "", overlay ? "h-[46%]" : "h-[30%]")}
        style={{ background: `linear-gradient(135deg, ${theme.brand}, ${theme.accent})` }}
      />
      <div className="mt-1.5 flex justify-center">
        <span className="h-[3px] w-10 rounded-sm" style={{ background: p.headerInk === "#ffffff" ? "#111" : p.headerInk, opacity: 0.7 }} />
      </div>
      <div className="mx-2 mt-1.5 flex gap-1">{[0, 1, 2, 3].map(card)}</div>
      <div
        className="absolute inset-x-0 bottom-0 h-[10%]"
        style={{
          background: p.footer,
          borderTop: p.footer === "#ffffff" || p.footer === "#f9fafb" ? "1px solid rgba(0,0,0,.08)" : undefined,
          borderRadius: p.footerRound ? "10px 10px 0 0" : undefined,
        }}
      />
    </div>
  );
}
