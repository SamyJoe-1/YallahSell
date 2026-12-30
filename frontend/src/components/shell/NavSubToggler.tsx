"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import type { NavGroup } from "@/lib/nav";
import { Icon } from "./icons";

/**
 * A group child with its own fixed list (Order Purchases: Products by type,
 * Orders by status). Same behaviour as the countries list under "All Orders":
 * the row navigates, the chevron alone folds. Opens by itself on its page.
 */
export function NavSubToggler({
  child,
  active,
  onNavigate,
}: {
  child: NavGroup["children"][number];
  /** The current page is this child's page, whatever its `?view=`. */
  active: boolean;
  onNavigate?: () => void;
}) {
  const { t } = useI18n();
  const params = useSearchParams();
  const [manual, setManual] = React.useState<boolean | null>(null);
  const open = manual ?? active;
  const view = params.get("view");
  const rows = child.sub ?? [];
  const current = active
    ? rows.find((r) => new URLSearchParams(r.href.split("?")[1] ?? "").get("view") === view)
    : undefined;

  return (
    <div>
      <div
        className={cn(
          "cs-side-item flex items-center rounded-[var(--radius-sm)] text-[12.5px] font-semibold",
          active && !current
            ? "bg-[var(--brand-soft)] text-[var(--brand)]"
            : active
              ? "text-[var(--text-heading)]"
              : "text-[var(--text-muted)] hover:bg-[color-mix(in_srgb,var(--surface-card)_55%,transparent)] hover:text-[var(--text-heading)]",
        )}
      >
        <Link href={child.href} onClick={onNavigate} className="min-w-0 px-2.5 py-[7px] pe-1">
          <span className="cs-sidebar-label">{t(child.labelKey)}</span>
        </Link>
        <button
          type="button"
          aria-label={t(child.labelKey)}
          aria-expanded={open}
          onClick={() => setManual(!open)}
          className="grid h-4 w-4 shrink-0 place-items-center rounded transition-transform duration-200 hover:text-[var(--text-heading)]"
          style={{ transform: open ? "rotate(180deg)" : undefined }}
        >
          <Icon name="chevronDown" size={11} strokeWidth={2.5} />
        </button>
      </div>
      <div className="cs-subpages" data-open={open}>
        <div>
          <div className="ms-2.5 mt-0.5 flex flex-col gap-px border-s border-dashed border-[var(--border-default,var(--border))] ps-2">
            {rows.map((r) => (
              <Link
                key={r.key}
                href={r.href}
                onClick={onNavigate}
                className={cn(
                  "cs-side-item flex items-center gap-2 rounded-[var(--radius-sm)] px-2 py-[5px] text-[12px] font-medium",
                  r === current
                    ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                    : "text-[var(--text-faint)] hover:bg-[color-mix(in_srgb,var(--surface-card)_55%,transparent)] hover:text-[var(--text-heading)]",
                )}
              >
                <span className="cs-sidebar-label min-w-0 truncate">{t(r.labelKey)}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
