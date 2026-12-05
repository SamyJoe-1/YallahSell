"use client";

import * as React from "react";
import {
  Copy,
  ExternalLink,
  FolderTree,
  Globe,
  LayoutDashboard,
  Package,
  Palette,
  Receipt,
  Settings,
  ShoppingCart,
} from "lucide-react";
import { Spinner } from "@/components/ui/Modal";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { ErrorState } from "@/components/feedback/ErrorState";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { LandingLeadsTable } from "@/components/landing/LandingLeadsTable";
import { fetchStoreSettings, type StoreSettings } from "@/lib/api/landing";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/cn";
import { HubTabs } from "./hub-ui";
import { StoreOnboarding } from "./StoreOnboarding";
import { OverviewTab } from "./OverviewTab";
import { ProductsTab } from "./ProductsTab";
import { CategoriesTab } from "./CategoriesTab";
import { StoreEditor } from "./StoreEditor";
import { SettingsTab } from "./SettingsTab";
import { DomainTab } from "./DomainTab";
import { SubscriptionTab } from "./SubscriptionTab";

export type HubTab = "overview" | "products" | "categories" | "abandoned" | "design" | "domain" | "subscription" | "settings";
const TABS: HubTab[] = ["overview", "products", "categories", "abandoned", "design", "domain", "subscription", "settings"];

/**
 * Stores → My Store: ONE screen for everything a seller does with his shop —
 * what Landing Pages, Abandoned checkouts and the store editor used to be,
 * as three separate sidebar pages.
 *
 *   no store yet  → welcome + three-step onboarding
 *   store exists  → header (brand, link, status) + tabs:
 *                   Overview · Products · Categories · Abandoned · Design · Settings
 *
 * The active tab (and sub-tab) lives in the URL (`?tab=design&sub=hero`), so a
 * link, a refresh or the back button lands where the seller was.
 */
export function StoreHub({
  initialTab,
  initialSub,
  merchantId,
}: {
  initialTab?: string;
  initialSub?: string;
  /** 086 — staff opening one merchant's store from the Stores table. Absent =
   *  the signed-in merchant's own store. */
  merchantId?: string;
  /** 086 — staff: the Stores table to go back to. */
  backHref?: string;
}) {
  const { t } = useI18n();
  const me = useDashboardUser();
  const grants = me?.permissions ?? [];
  const isStaff = grants.includes("landing-pages.viewAll");
  const mayReview = grants.includes("landing-pages.review");

  const [tab, setTab] = React.useState<HubTab>(TABS.includes(initialTab as HubTab) ? (initialTab as HubTab) : "overview");
  const [sub, setSub] = React.useState<string | undefined>(initialSub);
  const [s, setS] = React.useState<StoreSettings | null>(null);
  const [error, setError] = React.useState(false);
  // Bumped on every reload: tabs that keep local copies (products, categories)
  // are keyed by it, so they re-seed from the fresh document.
  const [version, setVersion] = React.useState(0);

  const staffWithoutMerchant = isStaff && !merchantId;
  const load = React.useCallback(() => {
    // Staff without a merchant are on their way to /stores (below): loading
    // their OWN (empty) store would flash the onboarding first.
    if (staffWithoutMerchant) return;
    fetchStoreSettings(merchantId)
      .then((x) => {
        setError(false);
        setS(x);
        setVersion((v) => v + 1);
      })
      .catch(() => setError(true));
  }, [merchantId, staffWithoutMerchant]);

  React.useEffect(() => {
    load();
  }, [load]);

  // 086 — "My store" is a merchant screen. Staff manage stores from the
  // Stores table, so a staff visit without a merchant goes there.
  const router = useAppRouter();
  React.useEffect(() => {
    if (isStaff && !merchantId) router.replace("/stores");
  }, [isStaff, merchantId, router]);

  // 086 — every tab switch is a HISTORY ENTRY, so the browser's Back button
  // returns to the previous tab instead of leaving the store. `popstate` reads
  // the tab back out of the URL.
  const go = React.useCallback((next: HubTab, nextSub?: string) => {
    setTab(next);
    setSub(nextSub);
    const q = new URLSearchParams(window.location.search);
    q.set("tab", next);
    if (nextSub) q.set("sub", nextSub);
    else q.delete("sub");
    window.history.pushState({ hubTab: next }, "", `?${q.toString()}`);
  }, []);

  React.useEffect(() => {
    const onPop = () => {
      const q = new URLSearchParams(window.location.search);
      const k = q.get("tab");
      setTab(TABS.includes(k as HubTab) ? (k as HubTab) : "overview");
      setSub(q.get("sub") ?? undefined);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const mid = merchantId;
  const saved = (next: StoreSettings, nextTab?: HubTab) => {
    setS(next);
    setVersion((v) => v + 1);
    if (nextTab) go(nextTab);
  };

  return (
    <div className="flex w-full flex-col gap-4">
      {error ? <ErrorState code={500} /> : null}
      {!error && !s && !staffWithoutMerchant ? (
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      ) : null}

      {s && s.stores.length ? <StoreSwitcher s={s} /> : null}

      {s && !s.exists ? (
        <StoreOnboarding
          settings={s}
          merchantId={mid}
          onDone={(next, nextTab) => {
            // Stay on the store just created, not the merchant's first one.
            const q = new URLSearchParams(window.location.search);
            if (next.id) q.set("store", next.id);
            window.history.replaceState(null, "", `?${q.toString()}`);
            saved(next, nextTab);
          }}
        />
      ) : null}

      {s && s.exists ? (
        <>
          <StoreHeader s={s} onCustomize={() => go("design")} />
          <HubTabs<HubTab>
            value={tab}
            onChange={(k) => go(k)}
            tabs={[
              { key: "overview", label: t("hub.tab.overview"), icon: LayoutDashboard },
              { key: "products", label: t("hub.tab.products"), icon: Package, badge: s.stats.pendingPages || undefined },
              { key: "categories", label: t("hub.tab.categories"), icon: FolderTree },
              { key: "abandoned", label: t("hub.tab.abandoned"), icon: ShoppingCart, badge: s.stats.openLeads || undefined },
              { key: "design", label: t("hub.tab.design"), icon: Palette },
              { key: "domain", label: t("hub.tab.domain"), icon: Globe },
              { key: "subscription", label: t("hub.tab.subscription"), icon: Receipt },
              { key: "settings", label: t("hub.tab.settings"), icon: Settings },
            ]}
          />
          {tab === "overview" ? <OverviewTab s={s} go={go} merchantId={mid} /> : null}
          {tab === "products" ? (
            <ProductsTab key={version} s={s} merchantId={mid} isStaff={isStaff} mayReview={mayReview} onChanged={load} sub={sub} go={go} />
          ) : null}
          {tab === "categories" ? <CategoriesTab key={version} s={s} merchantId={mid} /> : null}
          {tab === "abandoned" ? <LandingLeadsTable embedded merchantId={mid} /> : null}
          {/* 088 — "Design" opens the full-screen editor with the live preview. */}
          {tab === "design" ? (
            <StoreEditor key={`d${version}`} s={s} merchantId={mid} onSaved={saved} onClose={() => go("overview")} />
          ) : null}
          {tab === "subscription" ? <SubscriptionTab merchantId={mid} /> : null}
          {tab === "domain" ? <DomainTab merchantId={mid} /> : null}
          {tab === "settings" ? (
            <SettingsTab
              key={`s${version}`}
              s={s}
              merchantId={mid}
              initial={sub}
              isStaff={isStaff}
              mayReview={mayReview}
              onSaved={saved}
              onDeleted={() => window.location.assign(window.location.pathname)}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** 135 — one store per country: pick which one, or open another. */
function StoreSwitcher({ s }: { s: StoreSettings }) {
  const { t } = useI18n();
  const open = (id: string) => window.location.assign(`${window.location.pathname}?store=${id}`);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label={t("hub.stores.switch")}
        value={s.id ?? "new"}
        onChange={(e) => open(e.target.value)}
        className="h-9 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm"
      >
        {s.stores.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
            {x.countryName ? ` — ${x.countryName}` : ""}
          </option>
        ))}
        {s.id ? null : <option value="new">{t("hub.stores.add")}</option>}
      </select>
      {s.id && s.freeCountries.length ? (
        <button
          type="button"
          onClick={() => open("new")}
          className="inline-flex h-9 items-center rounded-[var(--radius-md)] border border-[var(--border)] px-3 text-sm hover:bg-[var(--surface-muted)]"
        >
          + {t("hub.stores.add")}
        </button>
      ) : null}
    </div>
  );
}

function StoreHeader({ s, onCustomize }: { s: StoreSettings; onCustomize: () => void }) {
  const { t } = useI18n();
  return (
    <header className="flex flex-wrap items-center gap-3">
      {s.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={s.logoUrl} alt="" className="h-12 w-12 rounded-[var(--radius-md)] border border-[var(--border)] bg-white object-contain p-1" />
      ) : (
        <span
          className="grid h-12 w-12 place-items-center rounded-[var(--radius-md)] text-lg font-bold text-white"
          style={{ background: s.brandColor }}
        >
          {(s.mark || s.name || "S").slice(0, 1)}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h1 className="truncate text-xl font-semibold">{s.name}</h1>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[11px] font-semibold",
              s.active ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-amber-500/15 text-amber-600 dark:text-amber-400",
            )}
          >
            {s.active ? t("lp.status.approved") : t("lp.status.pending")}
          </span>
        </div>
        <p className="truncate text-xs text-[var(--text-muted)]">{s.publicUrl ?? `/s/${s.slug}`}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onCustomize}
          className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--brand)] px-3 text-sm font-semibold text-white hover:brightness-110"
        >
          <Palette className="h-4 w-4" /> {t("hub.ed.title")}
        </button>
        {s.publicUrl ? (
          <button
            type="button"
            className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] px-3 text-sm hover:bg-[var(--surface-muted)]"
            onClick={() => {
              void navigator.clipboard?.writeText(s.publicUrl!);
              notify.success(t("store.copied"));
            }}
          >
            <Copy className="h-4 w-4" /> {t("act.copyUrl")}
          </button>
        ) : null}
        {s.publicUrl ? (
          <a
            href={s.publicUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] px-3 text-sm hover:bg-[var(--surface-muted)]"
          >
            <ExternalLink className="h-4 w-4" /> {t("hub.viewStore")}
          </a>
        ) : null}
      </div>
    </header>
  );
}
