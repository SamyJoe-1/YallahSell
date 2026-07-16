"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { Icon } from "./icons";

interface Suggestion {
  type: "order" | "product";
  id: string;
  label: string;
  hint: string;
  href: string;
}

/**
 * TODO(api): replace with the GraphQL quick-search query once the orders /
 * products modules ship. The component is fetcher-agnostic — only this
 * function changes.
 */
async function fetchSuggestions(q: string): Promise<Suggestion[]> {
  const DEMO: Suggestion[] = [
    { type: "order", id: "CS-1042", label: "#CS-1042 · Rana Diab", hint: "$182.00 · shipped", href: "/dashboard/orders/CS-1042" },
    { type: "order", id: "CS-1041", label: "#CS-1041 · Omar Khalil", hint: "$64.50 · pending", href: "/dashboard/orders/CS-1041" },
    { type: "order", id: "CS-1040", label: "#CS-1040 · Lina Saad", hint: "$412.90 · delivered", href: "/dashboard/orders/CS-1040" },
    { type: "product", id: "P-201", label: "Wireless Earbuds Pro", hint: "SKU EBP-201 · 320 in stock", href: "/dashboard/products/P-201" },
    { type: "product", id: "P-114", label: "Smart Posture Corrector", hint: "SKU SPC-114 · 68 in stock", href: "/dashboard/products/P-114" },
  ];
  const needle = q.toLowerCase();
  return DEMO.filter(
    (s) => s.label.toLowerCase().includes(needle) || s.id.toLowerCase().includes(needle),
  );
}

export function SearchBox({ className }: { className?: string }) {
  const { t } = useI18n();
  const router = useAppRouter();
  const [q, setQ] = React.useState("");
  const [results, setResults] = React.useState<Suggestion[] | null>(null);
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const seqRef = React.useRef(0);

  const onInput = (value: string) => {
    setQ(value);
    if (value.trim().length < 2) {
      seqRef.current++; // cancel any in-flight suggestion
      setResults(null);
      setOpen(false);
    }
  };

  // Suggest after the user stops typing (350ms), Google-style.
  React.useEffect(() => {
    if (q.trim().length < 2) return;
    const seq = ++seqRef.current;
    const timer = setTimeout(() => {
      void fetchSuggestions(q.trim()).then((r) => {
        if (seqRef.current !== seq) return; // stale response
        setResults(r);
        setOpen(true);
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [q]);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const go = (s: Suggestion) => {
    setOpen(false);
    setQ("");
    router.push(s.href);
  };

  return (
    <div ref={rootRef} className={cn("cs-search-box relative", className)}>
      <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-[var(--text-faint)]">
        <Icon name="search" size={14} strokeWidth={2} />
      </span>
      <input
        type="search"
        value={q}
        onChange={(e) => onInput(e.target.value)}
        onFocus={() => results && setOpen(true)}
        placeholder={t("shell.search")}
        aria-label={t("shell.search")}
        className={cn(
          "h-9 w-full rounded-full border border-[var(--border-default,var(--border))] bg-[var(--surface-card)]/70 ps-9 pe-3",
          "text-[13px] font-medium text-[var(--text-heading)] placeholder:text-[var(--text-faint)]",
          "outline-none transition-all focus:border-primary-500 focus:ring-2 focus:ring-[var(--ring)]/30",
        )}
      />
      {open && results && (
        <div className="cs-glass cs-pop absolute start-0 end-0 top-[calc(100%+8px)] z-[70] overflow-hidden rounded-2xl p-1.5">
          {results.length === 0 && (
            <p className="px-3 py-2.5 text-[12.5px] font-medium text-[var(--text-muted)]">
              {t("shell.searchNoResults")}
            </p>
          )}
          {results.map((s) => (
            <button
              key={`${s.type}-${s.id}`}
              type="button"
              onClick={() => go(s)}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start transition-colors hover:bg-[var(--surface-sunken)]"
            >
              <span
                className={cn(
                  "grid h-7 w-7 shrink-0 place-items-center rounded-lg",
                  s.type === "order"
                    ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                    : "bg-accent-100 text-accent-700 dark:bg-accent-950 dark:text-accent-300",
                )}
              >
                <Icon name={s.type === "order" ? "orders" : "products"} size={13} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-bold text-[var(--text-heading)]">
                  {s.label}
                </span>
                <span className="block truncate text-[11px] font-medium text-[var(--text-muted)]">
                  {s.hint}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
