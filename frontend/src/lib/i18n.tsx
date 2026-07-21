"use client";

/**
 * In-house i18n — deliberately dependency-free (doctrine §2.4: no new deps
 * without approval). The dashboard is auth-gated, so URL-based locales buy
 * no SEO; the locale persists like the theme (localStorage, pre-paint script
 * in the root layout sets <html lang dir> before hydration to avoid flicker).
 * Swappable for next-intl later if public pages ever need locale URLs.
 */
import * as React from "react";

export type Locale = "en" | "ar";

export const LOCALE_KEY = "cs-locale";

const en = {
  // shell
  "nav.dashboard": "Dashboard",
  "nav.orders": "Orders",
  "nav.allOrders": "All orders",
  "nav.createOrder": "Create order",
  "nav.products": "Products",
  "nav.allProducts": "All products",
  "nav.createProduct": "Create product",
  "nav.customers": "Customers",
  "nav.leads": "Leads",
  "nav.coldSales": "Cold sales",
  "nav.marketers": "Marketers",
  "nav.delivery": "Delivery",
  "nav.warehouses": "Warehouses",
  "nav.wallet": "Wallet",
  "nav.analytics": "Analytics",
  "nav.integrations": "Integrations",
  "nav.users": "Users",
  "nav.roles": "Roles & permissions",
  "nav.appLogs": "Application logs",
  "nav.perfLogs": "Performance logs",
  "nav.cache": "Cache management",
  "nav.settings": "Settings",
  "nav.store": "Store",
  "nav.insights": "Insights",
  "nav.platform": "Platform",
  "nav.account": "Account",
  "shell.logout": "Logout",
  "shell.profile": "Profile",
  "shell.collapse": "Collapse sidebar",
  "shell.expand": "Expand sidebar",
  "shell.openMenu": "Open menu",
  "shell.closeMenu": "Close menu",
  "shell.notifications": "Notifications",
  "shell.readAll": "Read all",
  "shell.clearAll": "Clear all",
  "shell.markRead": "Mark as read",
  "shell.clear": "Clear",
  "shell.noNotifications": "You're all caught up 🎉",
  "shell.search": "Search orders, products…",
  "shell.searchNoResults": "No matches",
  "shell.theme": "Theme",
  "shell.light": "Light",
  "shell.dark": "Dark",
  "shell.language": "Language",
  "shell.contactUs": "Contact us",
  "shell.contactWhatsapp": "WhatsApp",
  "notif.all": "All",
  "notif.orders": "Orders",
  "notif.products": "Products",
  "notif.system": "System",
} as const;

export type MessageKey = keyof typeof en;

const ar: Record<MessageKey, string> = {
  "nav.dashboard": "لوحة التحكم",
  "nav.orders": "الطلبات",
  "nav.allOrders": "كل الطلبات",
  "nav.createOrder": "إنشاء طلب",
  "nav.products": "المنتجات",
  "nav.allProducts": "كل المنتجات",
  "nav.createProduct": "إنشاء منتج",
  "nav.customers": "العملاء",
  "nav.leads": "العملاء المحتملون",
  "nav.coldSales": "المبيعات الباردة",
  "nav.marketers": "المسوّقون",
  "nav.delivery": "شركات التوصيل",
  "nav.warehouses": "المستودعات",
  "nav.wallet": "المحفظة",
  "nav.analytics": "التحليلات",
  "nav.integrations": "التكاملات",
  "nav.users": "المستخدمون",
  "nav.roles": "الأدوار والصلاحيات",
  "nav.appLogs": "سجلات التطبيق",
  "nav.perfLogs": "سجلات الأداء",
  "nav.cache": "إدارة الذاكرة المؤقتة",
  "nav.settings": "الإعدادات",
  "nav.store": "المتجر",
  "nav.insights": "الرؤى",
  "nav.platform": "المنصة",
  "nav.account": "الحساب",
  "shell.logout": "تسجيل الخروج",
  "shell.profile": "الملف الشخصي",
  "shell.collapse": "طيّ القائمة",
  "shell.expand": "توسيع القائمة",
  "shell.openMenu": "فتح القائمة",
  "shell.closeMenu": "إغلاق القائمة",
  "shell.notifications": "الإشعارات",
  "shell.readAll": "قراءة الكل",
  "shell.clearAll": "مسح الكل",
  "shell.markRead": "تحديد كمقروء",
  "shell.clear": "مسح",
  "shell.noNotifications": "لا إشعارات جديدة 🎉",
  "shell.search": "ابحث في الطلبات والمنتجات…",
  "shell.searchNoResults": "لا نتائج",
  "shell.theme": "المظهر",
  "shell.light": "فاتح",
  "shell.dark": "داكن",
  "shell.language": "اللغة",
  "shell.contactUs": "تواصل معنا",
  "shell.contactWhatsapp": "واتساب",
  "notif.all": "الكل",
  "notif.orders": "الطلبات",
  "notif.products": "المنتجات",
  "notif.system": "النظام",
};

const DICTS: Record<Locale, Record<MessageKey, string>> = { en, ar };

export function isRtl(locale: Locale): boolean {
  return locale === "ar";
}

function readStoredLocale(): Locale {
  if (typeof window === "undefined") return "en";
  try {
    const v = localStorage.getItem(LOCALE_KEY);
    return v === "ar" ? "ar" : "en";
  } catch {
    return "en";
  }
}

interface I18nContextValue {
  locale: Locale;
  dir: "ltr" | "rtl";
  t: (key: MessageKey) => string;
  setLocale: (locale: Locale) => void;
}

const I18nContext = React.createContext<I18nContextValue | null>(null);

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = React.useState<Locale>(readStoredLocale);

  /*
    Re-assert lang/dir after hydration. The pre-paint script in the root layout
    sets them before first paint, but React reconciles <html lang="en"> during
    hydration and clobbers both — leaving Arabic text laid out LTR on every
    refresh. This syncs the DOM to the provider's locale, which is the only
    place that knows the truth.
  */
  React.useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = isRtl(locale) ? "rtl" : "ltr";
  }, [locale]);

  const setLocale = React.useCallback((next: Locale) => {
    setLocaleState(next);
    const dir = isRtl(next) ? "rtl" : "ltr";
    document.documentElement.lang = next;
    document.documentElement.dir = dir;
    try {
      localStorage.setItem(LOCALE_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  const value = React.useMemo<I18nContextValue>(
    () => ({
      locale,
      dir: isRtl(locale) ? "rtl" : "ltr",
      t: (key) => DICTS[locale][key] ?? en[key] ?? key,
      setLocale,
    }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = React.useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside <LocaleProvider>");
  return ctx;
}
