"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PlatformProvider } from "@/components/custom-platform/PlatformContext";
import { fetchCustomPlatform, type CustomPlatform } from "@/lib/api/customPlatform";
import { friendlyMessage } from "@/lib/useResource";

const BASE = "/website-integration/custom-platform";

/**
 * One store integration = its own routes: /products, /orders, /edit. This layout
 * only loads the store once and draws the header + route tabs; every tab is a
 * real page of its own (own URL, own history entry, deep-linkable).
 */
export default function PlatformLayout({ children }: { children: React.ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const pathname = usePathname();
  const [platform, setPlatform] = React.useState<CustomPlatform | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [tick, setTick] = React.useState(0);
  const reload = React.useCallback(() => setTick((n) => n + 1), []);

  React.useEffect(() => {
    let live = true;
    fetchCustomPlatform(Number(id))
      .then((p) => live && setPlatform(p))
      .catch((e) => live && setErr(friendlyMessage(e).message));
    return () => {
      live = false;
    };
  }, [id, tick]);

  const tabs = [
    { href: `${BASE}/${id}/products`, label: "Products" },
    { href: `${BASE}/${id}/orders`, label: "Order status webhook" },
    { href: `${BASE}/${id}/edit`, label: "Store settings" },
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <Link href={BASE} className="mb-2 inline-flex items-center gap-1 text-sm text-[var(--text-body)] hover:underline">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> All stores
      </Link>
      <h1 className="mb-1 text-xl font-semibold">{platform?.name ?? "…"}</h1>
      {platform && (
        <p className="mb-4 text-xs text-[var(--text-body)]">
          Merchant: {platform.marketerName ?? "— not linked —"} · {platform.baseUrl}
        </p>
      )}
      <nav className="mb-4 flex flex-wrap gap-1 border-b border-[var(--border)]" aria-label="Store sections">
        {tabs.map((t) => {
          const on = pathname === t.href;
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={on ? "page" : undefined}
              className={`-mb-px border-b-2 px-3 py-2 text-sm ${
                on ? "border-primary-500 font-medium text-[var(--text-strong,inherit)]" : "border-transparent text-[var(--text-body)] hover:text-[var(--text-strong,inherit)]"
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>
      {err && <p className="text-sm text-danger">{err}</p>}
      {platform && <PlatformProvider value={{ platform, reload }}>{children}</PlatformProvider>}
      {!platform && !err && <p className="text-sm text-[var(--text-body)]">Loading…</p>}
    </div>
  );
}
