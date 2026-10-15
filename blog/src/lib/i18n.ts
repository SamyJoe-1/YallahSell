/**
 * Two locales, URL-addressed: English at /blog/*, Arabic at /blog/ar/*.
 * Each has its OWN root layout (app/(en) and app/(ar)), so <html lang dir> is
 * correct in the server HTML — no pre-paint script rewriting it.
 */
export type Locale = "en" | "ar";
export const LOCALES: Locale[] = ["en", "ar"];
export const isLocale = (v: unknown): v is Locale => v === "en" || v === "ar";

export const dir = (l: Locale): "ltr" | "rtl" => (l === "ar" ? "rtl" : "ltr");

/** Path inside the app (basePath is added by Next's <Link>). */
export function localePath(l: Locale, path = "/"): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  if (l === "en") return p;
  return p === "/" ? "/ar" : `/ar${p}`;
}

export const postPath = (l: Locale, slug: string) => localePath(l, `/${encodeURIComponent(slug)}`);
export const categoryPath = (l: Locale, slug: string) => localePath(l, `/category/${encodeURIComponent(slug)}`);

const en = {
  brand: "YallahSell Blog",
  tagline: "Playbooks for cash-on-delivery e-commerce in the Middle East",
  latest: "Latest articles",
  featured: "Featured",
  allPosts: "All",
  readMore: "Read article",
  minRead: (n: number) => `${n} min read`,
  olderPosts: "Older posts",
  newestPosts: "Back to newest",
  search: "Search",
  searchPlaceholder: "Search articles…",
  searchResults: (q: string) => `Results for “${q}”`,
  noResults: "No articles matched. Try fewer or different words.",
  contents: "On this page",
  faq: "Frequently asked questions",
  related: "Keep reading",
  share: "Share",
  copyLink: "Copy link",
  copied: "Copied",
  by: "By",
  published: "Published",
  updated: "Updated",
  home: "Blog",
  categories: "Topics",
  notFoundTitle: "This page doesn’t exist",
  notFoundBody: "The article may have moved. Try the latest posts or search.",
  backHome: "Go to the blog",
  advertisement: "Advertisement",
  sponsored: "Sponsored",
  language: "العربية",
  languageLabel: "Language",
  mainSite: "YallahSell",
  startSelling: "Start selling",
  adblockTitle: "Please turn off your ad blocker",
  adblockBody:
    "Ads keep these guides free. Pause your ad blocker for yallahsell.com, then reload — it takes five seconds.",
  adblockClose: "Close",
  adblockReload: "I’ve turned it off — reload",
  skip: "Skip to content",
  theme: "Toggle dark mode",
  summary: "Summary",
  rights: "All rights reserved.",
  privacy: "Privacy",
  terms: "Terms",
  rss: "RSS",
  searchLatest: "Latest articles",
  searchAll: "See all results",
  searching: "Searching…",
  searchLimited: "Too many searches — try again in a minute.",
  searchError: "Search is unavailable right now.",
  close: "Close",
  clear: "Clear",
  navigate: "navigate",
  openLabel: "open",
};
type Dict = typeof en;

const ar: Dict = {
  brand: "مدونة يلا سيل",
  tagline: "أدلة عملية للتجارة الإلكترونية بالدفع عند الاستلام في الشرق الأوسط",
  latest: "أحدث المقالات",
  featured: "مختارات",
  allPosts: "الكل",
  readMore: "اقرأ المقال",
  minRead: (n: number) => (n === 1 ? "دقيقة قراءة" : n === 2 ? "دقيقتان قراءة" : n <= 10 ? `${n} دقائق قراءة` : `${n} دقيقة قراءة`),
  olderPosts: "مقالات أقدم",
  newestPosts: "العودة للأحدث",
  search: "بحث",
  searchPlaceholder: "ابحث في المقالات…",
  searchResults: (q: string) => `نتائج «${q}»`,
  noResults: "لا توجد نتائج. جرّب كلمات أقل أو مختلفة.",
  contents: "في هذه الصفحة",
  faq: "الأسئلة الشائعة",
  related: "تابع القراءة",
  share: "شارك",
  copyLink: "نسخ الرابط",
  copied: "تم النسخ",
  by: "بقلم",
  published: "نُشر",
  updated: "حُدّث",
  home: "المدونة",
  categories: "المواضيع",
  notFoundTitle: "هذه الصفحة غير موجودة",
  notFoundBody: "ربما نُقل المقال. جرّب أحدث المقالات أو البحث.",
  backHome: "اذهب إلى المدونة",
  advertisement: "إعلان",
  sponsored: "ممول",
  language: "English",
  languageLabel: "اللغة",
  mainSite: "يلا سيل",
  startSelling: "ابدأ البيع",
  adblockTitle: "يرجى إيقاف مانع الإعلانات",
  adblockBody:
    "الإعلانات تُبقي هذه الأدلة مجانية. أوقف مانع الإعلانات لموقع yallahsell.com ثم أعد التحميل — يستغرق خمس ثوانٍ.",
  adblockClose: "إغلاق",
  adblockReload: "أوقفته — أعد التحميل",
  skip: "انتقل إلى المحتوى",
  theme: "تبديل الوضع الداكن",
  summary: "الخلاصة",
  rights: "جميع الحقوق محفوظة.",
  privacy: "الخصوصية",
  terms: "الشروط",
  rss: "RSS",
  searchLatest: "أحدث المقالات",
  searchAll: "عرض كل النتائج",
  searching: "جارٍ البحث…",
  searchLimited: "عمليات بحث كثيرة — حاول بعد دقيقة.",
  searchError: "البحث غير متاح حالياً.",
  close: "إغلاق",
  clear: "مسح",
  navigate: "تنقل",
  openLabel: "فتح",
};

export const t = (l: Locale): Dict => (l === "ar" ? ar : en);

export function formatDate(l: Locale, iso: string): string {
  return new Intl.DateTimeFormat(l === "ar" ? "ar-EG" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(iso));
}

/**
 * Feed cursors are opaque base64url of "<ms>:<id>" (backend blog.cursor.ts).
 * A malformed one must 404 — the API would silently serve page 1, which is a
 * duplicate-content URL.
 */
export function isCursor(raw: string): boolean {
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(raw)) return false;
  try {
    const s = atob(raw.replace(/-/g, "+").replace(/_/g, "/"));
    return /^\d{1,15}:\d{1,19}$/.test(s);
  } catch {
    return false;
  }
}
