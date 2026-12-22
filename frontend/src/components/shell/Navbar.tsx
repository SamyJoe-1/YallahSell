"use client";
import { hasMerchantActions } from "@/lib/dashboard-kind";

import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/cn";
import { useI18n, type Locale } from "@/lib/i18n";
import { writeClientPref } from "@/lib/client-prefs";
import { breadcrumbFor } from "@/lib/nav";
import type { AuthUser } from "@/lib/api/auth";
import { Icon } from "./icons";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { GlassDropdown, DropdownItem, DropdownDivider } from "./GlassDropdown";
import { SearchBox } from "./SearchBox";
import { BrandLogo } from "./Sidebar";
import { StringLights } from "@/components/festive/decor";
import { FESTIVE } from "@/lib/festive";

/* ── Flags (inline SVG) ─────────────────────────────────────────────── */
function FlagSA({ size = 16 }: { size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- tiny static SVG from /public
    <img
      src="/flags/sa.svg"
      alt=""
      width={size}
      height={size * 0.72}
      className="rounded-[3px] shadow-sm"
      style={{ objectFit: "cover" }}
      aria-hidden
    />
  );
}
function FlagUS({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.72} viewBox="0 0 25 18" className="rounded-[3px] shadow-sm" aria-hidden>
      <rect width="25" height="18" fill="#fff" />
      {[0, 2, 4, 6, 8, 10, 12].map((y) => (
        <rect key={y} y={y * 1.385} width="25" height="1.385" fill="#b22234" />
      ))}
      <rect width="10" height="7" fill="#3c3b6e" />
    </svg>
  );
}

const LANGS: Array<{ code: Locale; label: string; flag: React.ReactNode }> = [
  { code: "en", label: "English", flag: <FlagUS /> },
  { code: "ar", label: "العربية", flag: <FlagSA /> },
];

/* ── Theme switcher (moved from sidebar to navbar per spec) ─────────── */
function useTheme() {
  // Lazy init — the navbar first renders client-side (after the auth check),
  // so the pre-paint theme class is already on <html>.
  const [dark, setDark] = React.useState(
    () => typeof document !== "undefined" && document.documentElement.classList.contains("dark"),
  );
  const set = React.useCallback((next: boolean) => {
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    writeClientPref("cs-theme", next ? "dark" : "light");
  }, []);
  return { dark, set };
}

function ThemePill({ dark, onSet }: { dark: boolean; onSet: (dark: boolean) => void }) {
  const { t } = useI18n();
  return (
    <span className="inline-flex gap-0.5 rounded-full bg-[var(--surface-sunken)]/80 p-[3px]">
      {(
        [
          [false, "sun", t("shell.light")],
          [true, "moon", t("shell.dark")],
        ] as const
      ).map(([val, icon, label]) => (
        <button
          key={icon}
          type="button"
          aria-label={label}
          onClick={() => onSet(val)}
          className={cn(
            "grid h-[30px] w-[30px] place-items-center rounded-full transition-all duration-150",
            dark === val
              ? "bg-[var(--surface-card)] text-[var(--brand)] shadow-sm"
              : "text-[var(--text-faint)] hover:text-[var(--text-muted)]",
          )}
        >
          <Icon name={icon} size={14} strokeWidth={2} />
        </button>
      ))}
    </span>
  );
}

/* ── User ID row (avatar dropdown): "ID:" in brand color + copy-to-clipboard ── */
function UserIdRow({ id }: { id?: string }) {
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  if (!id) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(id);
    } catch {
      // Fallback for non-secure contexts / older browsers.
      const ta = document.createElement("textarea");
      ta.value = id;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch {
        /* ignore */
      }
      ta.remove();
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className="mt-px flex items-center gap-1.5">
      <span className="shrink-0 text-xs font-extrabold text-[var(--brand)]">ID:</span>
      <span
        className="min-w-0 flex-1 truncate font-mono text-xs font-bold text-[var(--text-muted)]"
        title={id}
      >
        {id}
      </span>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? "User ID copied" : "Copy user ID"}
        title={copied ? "Copied" : "Copy ID"}
        className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-[var(--text-faint)] transition-colors hover:bg-[var(--surface-sunken)] hover:text-[var(--brand)]"
      >
        <Icon name={copied ? "check" : "copy"} size={13} strokeWidth={2} />
      </button>
    </div>
  );
}

/* ── Navbar ─────────────────────────────────────────────────────────── */
function MobileSearch({ label, className }: { label: string; className: string }) {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <div className="max-[350px]:hidden sm:hidden">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        aria-haspopup="dialog"
        className={cn(className, "rounded-full")}
      >
        <Icon name="search" size={16} strokeWidth={2} />
      </button>
      {open && (
        <div className="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-label={label}>
          <div className="absolute inset-0 bg-[var(--scrim)]" onClick={() => setOpen(false)} />
          <div className="cs-glass cs-pop absolute inset-x-3 top-3 rounded-2xl p-3">
            <SearchBox autoFocus onDone={() => setOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}

export function Navbar({
  user,
  unreadCount,
  onOpenNotifications,
  onOpenDrawer,
  onLogout,
}: {
  user: AuthUser | null;
  unreadCount: number;
  onOpenNotifications: () => void;
  onOpenDrawer: () => void;
  onLogout: () => void;
}) {
  const { t, locale, setLocale } = useI18n();
  const router = useAppRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { dark, set: setTheme } = useTheme();
  const [langOpen, setLangOpen] = React.useState(false);
  const [profileOpen, setProfileOpen] = React.useState(false);

  const crumbs = breadcrumbFor(pathname, searchParams.toString());
  const lang = LANGS.find((l) => l.code === locale) ?? LANGS[0];
  const fullName = user ? `${user.firstName} ${user.lastName}`.trim() : "";
  const initials = fullName
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const squareBtn =
    "grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[var(--border-default,var(--border))] bg-[var(--surface-card)]/70 text-[var(--text-muted)] shadow-sm transition-all hover:text-[var(--brand)] hover:shadow-md";

  return (
    <header
      className="cs-navbar sticky top-0 z-[60] flex items-center gap-1.5 border-b border-[var(--border-subtle)] px-3 sm:gap-3 sm:px-5"
      style={{
        height: "var(--navbar-h)",
        background: "var(--glass-bg-strong)",
        backdropFilter: "var(--glass-blur)",
        WebkitBackdropFilter: "var(--glass-blur)",
      }}
    >
      {FESTIVE && <StringLights compact />}

      {/* Mobile: drawer opener */}
      <button
        type="button"
        onClick={onOpenDrawer}
        data-tour="menu"
        aria-label={t("shell.openMenu")}
        className={cn(squareBtn, "lg:hidden")}
      >
        <Icon name="menu" size={17} strokeWidth={2} />
      </button>

      {/* Mobile: brand logo beside the menu icon (sidebar hidden below lg).
          Horizontal lockup under 644px; icon-only mark from 644px up to lg. */}
      <Link
        href="/dashboard"
        aria-label="YallahSell"
        className="min-w-0 shrink lg:hidden"
      >
        <span className="min-[644px]:hidden">
          <BrandLogo collapsed={false} className="h-9 w-[112px]" />
        </span>
        <span className="hidden min-[644px]:block">
          <BrandLogo collapsed />
        </span>
      </Link>

      {/* Breadcrumb — start side, desktop only. Every crumb but the last is a
          link back to that section (e.g. "Products" from the Add Product page). */}
      <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 md:flex">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          const base = cn(
            "truncate text-[13px] font-semibold",
            last ? "text-[var(--text-heading)]" : "text-[var(--text-faint)]",
          );
          return (
            <React.Fragment key={`${c.labelKey}-${i}`}>
              {last || !c.href ? (
                <span className={base} aria-current={last ? "page" : undefined}>
                  {t(c.labelKey)}
                </span>
              ) : (
                <Link
                  href={c.href}
                  className={cn(
                    base,
                    "rounded transition-colors hover:text-[var(--text-body)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]",
                  )}
                >
                  {t(c.labelKey)}
                </Link>
              )}
              {!last && (
                <span className="text-[var(--text-faint)] rtl:-scale-x-100">
                  <Icon name="chevronEnd" size={11} strokeWidth={2.5} />
                </span>
              )}
            </React.Fragment>
          );
        })}
      </nav>

      <div className="flex-1" />

      {/* Search — self-hides when squeezed below 100px (container query) */}
      <div data-tour="search" className="cs-search-slot hidden sm:block">
        <SearchBox />
      </div>

      {/* Mobile (<sm): the search box has no room, so it becomes a circle icon
          that opens the same SearchBox (same quickSearch backend) in a popup. */}
      <span data-tour="search-mobile" className="contents"><MobileSearch label={t("shell.search")} className={squareBtn} /></span>

      {/* Language switcher */}
      <GlassDropdown
        open={langOpen}
        onOpenChange={setLangOpen}
        trigger={({ toggle }) => (
          <button
            type="button"
            onClick={toggle}
            aria-label={t("shell.language")}
            className="flex h-9 shrink-0 items-center gap-2 rounded-full border border-[var(--border-default,var(--border))] bg-[var(--surface-card)]/70 px-2.5 text-[12.5px] font-bold text-[var(--text-body)] shadow-sm transition-all hover:shadow-md sm:px-3"
          >
            {lang.flag}
            <span className="hidden xl:inline">{lang.label}</span>
            <span className="hidden text-[var(--text-faint)] xl:inline">
              <Icon name="chevronDown" size={11} strokeWidth={2.5} />
            </span>
          </button>
        )}
      >
        {LANGS.map((l) => (
          <DropdownItem
            key={l.code}
            active={l.code === locale}
            icon={l.flag}
            onClick={() => {
              setLocale(l.code);
              setLangOpen(false);
            }}
          >
            {l.label}
          </DropdownItem>
        ))}
      </GlassDropdown>

      {/* Notifications */}
      <button
        type="button"
        onClick={onOpenNotifications}
        data-tour="bell"
        aria-label={t("shell.notifications")}
        className={cn(squareBtn, "relative")}
      >
        <Icon name="bell" size={16} strokeWidth={2} />
        {unreadCount > 0 && (
          <span className="absolute -end-1 -top-1 grid min-w-[17px] place-items-center rounded-full bg-danger px-1 font-mono text-[9.5px] font-bold leading-[17px] text-white shadow-[0_2px_6px_rgba(224,68,68,.5)]">
            {/* 99+ matches the API's cap (NotificationsService.UNREAD_CAP):
                the server stops counting at 100, so any larger number here
                would be invented. */}
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {/* Theme — desktop only; lives in the profile dropdown on mobile */}
      <span className="hidden md:inline-flex">
        <ThemePill dark={dark} onSet={setTheme} />
      </span>

      {/* Profile pill */}
      <GlassDropdown
        open={profileOpen}
        onOpenChange={setProfileOpen}
        panelClassName="min-w-56"
        trigger={({ open, toggle }) => (
          <button
            type="button"
            onClick={toggle}
            data-tour="profile"
            aria-label={t("shell.profile")}
            className={cn(
              "flex h-10 shrink-0 items-center gap-2 rounded-full p-1 transition-all",
              "border border-[var(--glass-border)] shadow-sm",
              open ? "shadow-md" : "hover:shadow-md",
            )}
            style={{
              background: "var(--glass-bg)",
              backdropFilter: "var(--glass-blur)",
              WebkitBackdropFilter: "var(--glass-blur)",
            }}
          >
            {user?.avatar ? (
              <img
                src={user.avatar}
                alt={fullName || "avatar"}
                className="h-8 w-8 shrink-0 rounded-full object-cover"
              />
            ) : (
              <span
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[11.5px] font-bold text-white"
                style={{ background: "var(--brand-grad)" }}
              >
                {initials || "…"}
              </span>
            )}
            <span className="hidden max-w-28 truncate pe-1 text-[12.5px] font-bold text-[var(--text-heading)] sm:block">
              {fullName || "…"}
            </span>
            <span
              className="hidden pe-1.5 text-[var(--text-faint)] transition-transform duration-200 sm:block"
              style={{ transform: profileOpen ? "rotate(180deg)" : undefined }}
            >
              <Icon name="chevronDown" size={11} strokeWidth={2.5} />
            </span>
          </button>
        )}
      >
        <div className="px-3 pb-1.5 pt-2">
          <p className="truncate text-[13px] font-bold text-[var(--text-heading)]">{fullName}</p>
          {/* The handle, not the id: it is what the profile page titles itself
              with and what other people see, so this row and that page agree. */}
          {user?.username && (
            <p className="truncate text-[11.5px] text-[var(--text-muted)]">@{user.username}</p>
          )}
          <UserIdRow id={user?.id} />
        </div>
        <DropdownDivider />
        <DropdownItem
          icon={<Icon name="user" size={14} />}
          onClick={() => {
            setProfileOpen(false);
            // `/account`, never `/users/<my id>`: the latter is gated by
            // `users.view` — the staff-directory grant — which a merchant does
            // not hold and must not need to reach their own page.
            router.push("/account");
          }}
        >
          {t("shell.profile")}
        </DropdownItem>
        {hasMerchantActions(user?.roleKey) ? (
          <>
            <DropdownItem
              icon={<Icon name="wallet" size={14} />}
              onClick={() => {
                setProfileOpen(false);
                router.push("/wallet");
              }}
            >
              {t("nav.wallet")}
            </DropdownItem>
            <DropdownItem
              icon={<Icon name="orders" size={14} />}
              onClick={() => {
                setProfileOpen(false);
                router.push("/orders");
              }}
            >
              {t("nav.orders")}
            </DropdownItem>
          </>
        ) : (
          user?.permissions.includes("settings.manage") && (
            <DropdownItem
              icon={<Icon name="settings" size={14} />}
              onClick={() => {
                setProfileOpen(false);
                router.push("/dashboard/settings");
              }}
            >
              {t("nav.settings")}
            </DropdownItem>
          )
        )}
        {/* Mobile-only: theme switch lives here to save navbar space */}
        <div className="flex items-center justify-between px-3 py-2 md:hidden">
          <span className="text-[13px] font-semibold text-[var(--text-body)]">{t("shell.theme")}</span>
          <ThemePill dark={dark} onSet={setTheme} />
        </div>
        <DropdownDivider />
        <DropdownItem
          tone="danger"
          icon={
            <span className="rtl:-scale-x-100">
              <Icon name="logout" size={14} />
            </span>
          }
          onClick={() => {
            setProfileOpen(false);
            onLogout();
          }}
        >
          {t("shell.logout")}
        </DropdownItem>
      </GlassDropdown>
    </header>
  );
}
