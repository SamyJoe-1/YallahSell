import type { Locale, Localized } from "@/content/types";

/**
 * Chrome strings — the handful of words the SHELL says, as opposed to the
 * content, which carries its own translations inside each page.
 *
 * Kept small on purpose. Anything that reads like a sentence belongs in a
 * content block, where a translator can see it in context; a dictionary is the
 * right home only for labels with no surrounding prose.
 */
export const UI = {
  search: { en: "Search the docs", ar: "ابحث في التوثيق" },
  searchShort: { en: "Search", ar: "بحث" },
  searchEmpty: { en: "Nothing matches that.", ar: "لا توجد نتائج مطابقة." },
  searchHint: { en: "Type to search pages and sections", ar: "اكتب للبحث في الصفحات والأقسام" },
  onThisPage: { en: "On this page", ar: "في هذه الصفحة" },
  previous: { en: "Previous", ar: "السابق" },
  next: { en: "Next", ar: "التالي" },
  theme: { en: "Theme", ar: "المظهر" },
  light: { en: "Light", ar: "فاتح" },
  dark: { en: "Dark", ar: "داكن" },
  language: { en: "Language", ar: "اللغة" },
  poweredBy: { en: "Powered by", ar: "مدعوم من" },
  openPlatform: { en: "Open the platform", ar: "افتح المنصة" },
  openMarketplace: { en: "Open the marketplace", ar: "افتح السوق" },
  newTab: { en: "opens in a new tab", ar: "يفتح في تبويب جديد" },
  required: { en: "Required", ar: "مطلوب" },
  field: { en: "Field", ar: "الحقل" },
  type: { en: "Type", ar: "النوع" },
  meaning: { en: "What it does", ar: "وظيفته" },
  copy: { en: "Copy", ar: "نسخ" },
  copied: { en: "Copied", ar: "تم النسخ" },
  downloadMd: { en: "Download .md", ar: "تنزيل .md" },
  menu: { en: "Menu", ar: "القائمة" },
  close: { en: "Close", ar: "إغلاق" },
  docsTitle: { en: "Documentation", ar: "التوثيق" },
  notFound: { en: "That page does not exist.", ar: "هذه الصفحة غير موجودة." },
  backHome: { en: "Back to the overview", ar: "العودة إلى النظرة العامة" },
} satisfies Record<string, Localized>;

export type UiKey = keyof typeof UI;

export function ui(key: UiKey, locale: Locale): string {
  return UI[key][locale];
}
