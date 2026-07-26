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
  "nav.getStarted": "Get Started",
  "nav.dashboard": "Dashboard",
  "nav.overview": "Overview",
  // Sidebar labels for the service pages. Shorter than the marketing card
  // names on purpose — a sidebar row truncates at ~22 characters, and
  // "Warehousing & Fulfillment" would render as "Warehousing & Fulfil…".
  "nav.svcDropshipping": "Dropshipping",
  "nav.svcSourcing": "Sourcing",
  "nav.svcWarehousing": "Warehousing",
  "nav.svcLogistics": "Shipping & Logistics",
  "nav.svcCallCenter": "Call Center",
  "nav.svcB2bSales": "B2B Sales",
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
  // Get Started page. Copy that describes OUR SERVICES is not here — it lives
  // in lib/marketing/content.ts, so the dashboard and the public site can never
  // drift. These are only the page's own scaffolding strings.
  "gs.welcomeSub": "Here's everything you need to start selling across the Gulf.",
  "gs.marketTitle": "Pick your market",
  "gs.marketSub": "Choose where you want to sell. We'll show you what we run there.",
  "gs.marketCod": "Cash on delivery",
  "gs.marketChosen": "Selling in",
  "gs.marketChange": "Change market",
  "gs.servicesTitle": "What we can run for you in",
  "gs.servicesSub":
    "Everything is done in-house — no intermediaries — so one team is accountable for every step.",
  "gs.advantagesTitle": "Why sellers choose us",
  "gs.serviceBack": "Back to Get Started",
  "gs.serviceOther": "Other services",
  "gs.serviceCtaTitle": "Ready to start?",
  "gs.serviceCtaBody": "Talk to our team and we'll set this up for your account today.",
  "gs.serviceCtaButton": "Talk to our team",
} as const;

export type MessageKey = keyof typeof en;

const ar: Record<MessageKey, string> = {
  "nav.getStarted": "ابدأ من هنا",
  "nav.dashboard": "لوحة التحكم",
  "nav.overview": "نظرة عامة",
  "nav.svcDropshipping": "الدروب شيبينغ",
  "nav.svcSourcing": "التوريد",
  "nav.svcWarehousing": "التخزين",
  "nav.svcLogistics": "الشحن والخدمات اللوجستية",
  "nav.svcCallCenter": "مركز الاتصال",
  "nav.svcB2bSales": "مبيعات الشركات",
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
  "gs.welcomeSub": "كل ما تحتاجه لتبدأ البيع في أنحاء الخليج.",
  "gs.marketTitle": "اختر سوقك",
  "gs.marketSub": "حدّد أين تريد البيع، وسنعرض لك ما نديره هناك.",
  "gs.marketCod": "الدفع عند الاستلام",
  "gs.marketChosen": "تبيع في",
  "gs.marketChange": "تغيير السوق",
  "gs.servicesTitle": "ما يمكننا إدارته لك في",
  "gs.servicesSub": "كل شيء يُدار داخلياً — بلا وسطاء — ففريق واحد مسؤول عن كل خطوة.",
  "gs.advantagesTitle": "لماذا يختارنا البائعون",
  "gs.serviceBack": "العودة إلى ابدأ من هنا",
  "gs.serviceOther": "خدمات أخرى",
  "gs.serviceCtaTitle": "جاهز للبدء؟",
  "gs.serviceCtaBody": "تحدّث مع فريقنا وسنجهّز لك هذه الخدمة على حسابك اليوم.",
  "gs.serviceCtaButton": "تحدّث مع فريقنا",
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
