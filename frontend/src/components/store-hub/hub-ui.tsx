"use client";

import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Small building blocks for the My Store hub. Deliberately few: one tab bar,
 * one panel, one KPI tile, one row layout — so every tab of the hub reads the
 * same and nothing scrolls for the sake of chrome.
 */

export interface TabDef<K extends string> {
  key: K;
  label: string;
  icon: LucideIcon;
  badge?: number;
}

/** Horizontal, scrollable on phones, one line always. */
export function HubTabs<K extends string>({
  tabs,
  value,
  onChange,
  size = "md",
}: {
  tabs: TabDef<K>[];
  value: K;
  onChange: (k: K) => void;
  size?: "md" | "sm";
}) {
  return (
    <div
      role="tablist"
      className={cn(
        "flex gap-1 overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-1",
        "[scrollbar-width:none]",
      )}
    >
      {tabs.map((t) => {
        const on = t.key === value;
        const Icon = t.icon;
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.key)}
            className={cn(
              "inline-flex shrink-0 items-center gap-2 rounded-[calc(var(--radius-md)-4px)] font-medium transition",
              size === "md" ? "h-9 px-3.5 text-sm" : "h-8 px-3 text-xs",
              on
                ? "bg-[var(--surface)] text-[var(--text-strong)] shadow-sm"
                : "text-[var(--text-body)] hover:text-[var(--text-strong)]",
            )}
          >
            <Icon className={size === "md" ? "h-4 w-4" : "h-3.5 w-3.5"} aria-hidden />
            {t.label}
            {t.badge ? (
              <span className="rounded-full bg-[var(--brand)] px-1.5 text-[10px] font-semibold leading-4 text-white">
                {t.badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function Panel({
  title,
  hint,
  action,
  children,
  className,
}: {
  title?: string;
  hint?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5",
        className,
      )}
    >
      {title || action ? (
        <header className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title ? <h3 className="text-sm font-semibold text-[var(--text-strong)]">{title}</h3> : null}
            {hint ? <p className="mt-0.5 text-xs text-[var(--text-muted)]">{hint}</p> : null}
          </div>
          {action}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function Kpi({
  icon: Icon,
  label,
  value,
  sub,
  tone = "default",
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: "default" | "warning";
  onClick?: () => void;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "flex items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4 text-start",
        onClick && "transition hover:border-[var(--brand)]",
      )}
    >
      <span
        className={cn(
          "grid h-9 w-9 shrink-0 place-items-center rounded-full",
          tone === "warning"
            ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
            : "bg-[var(--brand)]/10 text-[var(--brand)]",
        )}
      >
        <Icon className="h-4.5 w-4.5" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-xs text-[var(--text-muted)]">{label}</span>
        <span className="block truncate text-lg font-semibold tabular-nums text-[var(--text-strong)]">{value}</span>
        {sub ? <span className="block text-[11px] text-[var(--text-muted)]">{sub}</span> : null}
      </span>
    </Tag>
  );
}

/** Two columns on desktop, one on phones — the default form grid of the hub. */
export function FormGrid({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("grid gap-3 sm:grid-cols-2", className)}>{children}</div>;
}

/** Sticky footer for a tab that edits several fields at once. */
export function SaveBar({
  dirty,
  children,
}: {
  dirty: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "sticky bottom-0 z-10 -mx-1 mt-4 flex items-center justify-end gap-2 rounded-[var(--radius-md)] px-1 py-3",
        "bg-[var(--bg)]/90 backdrop-blur",
        !dirty && "opacity-90",
      )}
    >
      {children}
    </div>
  );
}

/**
 * 086 — product create/edit URL. For staff working on a merchant's store it
 * carries the merchant (pre-selected in the wizard) and where to come back to.
 */
export function productHref(merchantId?: string, pageId?: string): string {
  const path = pageId ? `/my-store/products/${pageId}/edit` : "/my-store/products/new";
  if (!merchantId) return path;
  const q = new URLSearchParams({ merchant: merchantId, back: `/stores/${merchantId}?tab=products` });
  return `${path}?${q.toString()}`;
}
