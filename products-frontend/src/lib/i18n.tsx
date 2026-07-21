"use client";

/**
 * In-house i18n — same dependency-free pattern as project 1 (doctrine §2.4),
 * extended to the catalog's three locales (ar/en/ru — the DB's column
 * triples). English is the SSR/SEO baseline; the client switch re-renders and
 * refetches locale-resolved data. Locale persists in localStorage under the
 * SAME key as project 1, so a visitor crossing between the two properties
 * keeps their language.
 */
import * as React from "react";

export type Locale = "en" | "ar" | "ru";
export const LOCALE_KEY = "cs-locale"; // shared with project 1 on purpose
export const LOCALES: readonly Locale[] = ["en", "ar", "ru"];

const en = {
  "nav.home": "Home",
  "nav.dropshipping": "Dropshipping",
  "nav.allProducts": "All Products",
  "nav.searchPlaceholder": "Search products…",
  "search.title": "Find your product",
  "search.byText": "Search by name",
  "search.byImage": "Search by image",
  "search.imageHint": "Drag & drop an image, or click to upload",
  "search.imageSoon": "Image search is coming soon — text search works today.",
  "search.optionalText": "Add text (optional)",
  "search.noResults": "No products found — press Enter to browse everything",
  "search.viewAll": "See all results",
  "home.viewMore": "View more",
  "home.categoriesTitle": "Shop the way you think",
  "home.categoriesSub": "Every product, organized into the categories that matter.",
  "home.countriesTitle": "Sourcing across borders",
  "home.countriesSub": "Real inventory, in-country, ready to move.",
  "home.collectionsTitle": "Curated collections",
  "home.collectionsSub": "Hand-picked sets our team is watching right now.",
  "home.products": "products",
  "home.explore": "Explore",
  "contact.whatsapp": "Chat on WhatsApp",
  "contact.whatsappSub": "We usually reply in minutes",
  "nav.menu": "Menu",
  "nav.close": "Close",
  "nav.language": "Language",
  "nav.theme": "Theme",
  "listing.view.grid": "Grid view",
  "listing.view.list": "List view",
  "listing.searchLabel": "Search in results",
  "listing.searchPlaceholder": "Search products by name…",
  "listing.searchClear": "Clear search",
  "listing.title": "All Products",
  "listing.showing": "Showing {shown} of {total} products",
  "listing.page": "on page {page}",
  "listing.sortBy": "Sort by",
  "listing.sort.default": "Featured",
  "listing.sort.newest": "Newest",
  "listing.sort.priceAsc": "Price: low to high",
  "listing.sort.priceDesc": "Price: high to low",
  "listing.filters": "Filters",
  "listing.categories": "Categories",
  "listing.countries": "Countries",
  "listing.collections": "Collections",
  "listing.badges": "Highlights",
  "listing.price": "Price",
  "listing.minPrice": "Min",
  "listing.maxPrice": "Max",
  "listing.apply": "Apply",
  "listing.clear": "Clear all",
  "listing.empty": "Nothing matches those filters — loosen one and try again.",
  "listing.prev": "Previous",
  "listing.next": "Next",
  "product.comingSoon": "Coming soon",
  "product.comingSoonSub": "This product page is being crafted. Check back shortly.",
  "footer.tagline": "The product arm of the ClickShare platform — sourcing, dropshipping and fulfillment under one roof.",
  "footer.explore": "Explore",
  "footer.company": "Company",
  "footer.legal": "Legal",
  "footer.about": "About us",
  "footer.services": "Services",
  "footer.faq": "FAQ",
  "footer.contact": "Contact",
  "footer.terms": "Terms of service",
  "footer.privacy": "Privacy policy",
  "footer.startSelling": "Start selling",
  "footer.rights": "All rights reserved.",
  "theme.light": "Light",
  "theme.dark": "Dark",
  "error.title": "We couldn't load the catalog",
  "error.body": "This is on us, not you. Please refresh in a moment.",
} as const;

export type MessageKey = keyof typeof en;

const ar: Record<MessageKey, string> = {
  "nav.home": "الرئيسية",
  "nav.dropshipping": "دروب شيبينغ",
  "nav.allProducts": "كل المنتجات",
  "nav.searchPlaceholder": "ابحث عن المنتجات…",
  "search.title": "اعثر على منتجك",
  "search.byText": "البحث بالاسم",
  "search.byImage": "البحث بالصورة",
  "search.imageHint": "اسحب وأفلت صورة، أو انقر للرفع",
  "search.imageSoon": "البحث بالصورة قادم قريباً — البحث النصي يعمل الآن.",
  "search.optionalText": "أضف نصاً (اختياري)",
  "search.noResults": "لا توجد منتجات — اضغط Enter لتصفح الكل",
  "search.viewAll": "عرض كل النتائج",
  "home.viewMore": "عرض المزيد",
  "home.categoriesTitle": "تسوّق كما تفكّر",
  "home.categoriesSub": "كل منتج، منظّم ضمن الفئات التي تهمك.",
  "home.countriesTitle": "توريد عبر الحدود",
  "home.countriesSub": "مخزون حقيقي، داخل كل بلد، جاهز للتحرك.",
  "home.collectionsTitle": "تشكيلات مختارة",
  "home.collectionsSub": "مجموعات منتقاة يتابعها فريقنا الآن.",
  "home.products": "منتج",
  "home.explore": "استكشف",
  "contact.whatsapp": "تواصل عبر واتساب",
  "contact.whatsappSub": "نرد عادةً خلال دقائق",
  "nav.menu": "القائمة",
  "nav.close": "إغلاق",
  "nav.language": "اللغة",
  "nav.theme": "المظهر",
  "listing.view.grid": "عرض شبكي",
  "listing.view.list": "عرض قائمة",
  "listing.searchLabel": "ابحث داخل النتائج",
  "listing.searchPlaceholder": "ابحث عن منتج بالاسم…",
  "listing.searchClear": "مسح البحث",
  "listing.title": "كل المنتجات",
  "listing.showing": "عرض {shown} من {total} منتج",
  "listing.page": "في الصفحة {page}",
  "listing.sortBy": "ترتيب حسب",
  "listing.sort.default": "المميزة",
  "listing.sort.newest": "الأحدث",
  "listing.sort.priceAsc": "السعر: من الأقل للأعلى",
  "listing.sort.priceDesc": "السعر: من الأعلى للأقل",
  "listing.filters": "التصفية",
  "listing.categories": "الفئات",
  "listing.countries": "الدول",
  "listing.collections": "التشكيلات",
  "listing.badges": "المميزات",
  "listing.price": "السعر",
  "listing.minPrice": "الأدنى",
  "listing.maxPrice": "الأعلى",
  "listing.apply": "تطبيق",
  "listing.clear": "مسح الكل",
  "listing.empty": "لا نتائج مطابقة — خفف أحد الفلاتر وحاول مجدداً.",
  "listing.prev": "السابق",
  "listing.next": "التالي",
  "product.comingSoon": "قريباً",
  "product.comingSoonSub": "صفحة المنتج قيد الإعداد. عد قريباً.",
  "footer.tagline": "الذراع المنتجاتية لمنصة كليك شير — التوريد والدروب شيبينغ والتنفيذ تحت سقف واحد.",
  "footer.explore": "استكشف",
  "footer.company": "الشركة",
  "footer.legal": "قانوني",
  "footer.about": "من نحن",
  "footer.services": "الخدمات",
  "footer.faq": "الأسئلة الشائعة",
  "footer.contact": "تواصل معنا",
  "footer.terms": "شروط الخدمة",
  "footer.privacy": "سياسة الخصوصية",
  "footer.startSelling": "ابدأ البيع",
  "footer.rights": "جميع الحقوق محفوظة.",
  "theme.light": "فاتح",
  "theme.dark": "داكن",
  "error.title": "تعذّر تحميل الكتالوج",
  "error.body": "المشكلة من عندنا وليست منك. أعد التحديث بعد قليل.",
};

const ru: Record<MessageKey, string> = {
  "nav.home": "Главная",
  "nav.dropshipping": "Дропшиппинг",
  "nav.allProducts": "Все товары",
  "nav.searchPlaceholder": "Поиск товаров…",
  "search.title": "Найдите свой товар",
  "search.byText": "Поиск по названию",
  "search.byImage": "Поиск по изображению",
  "search.imageHint": "Перетащите изображение или нажмите для загрузки",
  "search.imageSoon": "Поиск по фото скоро — текстовый поиск уже работает.",
  "search.optionalText": "Добавьте текст (необязательно)",
  "search.noResults": "Ничего не найдено — нажмите Enter, чтобы посмотреть всё",
  "search.viewAll": "Все результаты",
  "home.viewMore": "Смотреть ещё",
  "home.categoriesTitle": "Покупайте так, как думаете",
  "home.categoriesSub": "Каждый товар — в нужной категории.",
  "home.countriesTitle": "Поставки без границ",
  "home.countriesSub": "Реальные запасы в каждой стране, готовые к отправке.",
  "home.collectionsTitle": "Подборки",
  "home.collectionsSub": "Наборы, за которыми следит наша команда.",
  "home.products": "товаров",
  "home.explore": "Смотреть",
  "contact.whatsapp": "Написать в WhatsApp",
  "contact.whatsappSub": "Обычно отвечаем за минуты",
  "nav.menu": "Меню",
  "nav.close": "Закрыть",
  "nav.language": "Язык",
  "nav.theme": "Тема",
  "listing.view.grid": "Сеткой",
  "listing.view.list": "Списком",
  "listing.searchLabel": "Поиск в результатах",
  "listing.searchPlaceholder": "Поиск товаров по названию…",
  "listing.searchClear": "Очистить поиск",
  "listing.title": "Все товары",
  "listing.showing": "Показано {shown} из {total} товаров",
  "listing.page": "на странице {page}",
  "listing.sortBy": "Сортировка",
  "listing.sort.default": "Рекомендуемые",
  "listing.sort.newest": "Новинки",
  "listing.sort.priceAsc": "Цена: по возрастанию",
  "listing.sort.priceDesc": "Цена: по убыванию",
  "listing.filters": "Фильтры",
  "listing.categories": "Категории",
  "listing.countries": "Страны",
  "listing.collections": "Подборки",
  "listing.badges": "Метки",
  "listing.price": "Цена",
  "listing.minPrice": "От",
  "listing.maxPrice": "До",
  "listing.apply": "Применить",
  "listing.clear": "Сбросить",
  "listing.empty": "Ничего не подходит — ослабьте фильтр и попробуйте снова.",
  "listing.prev": "Назад",
  "listing.next": "Вперёд",
  "product.comingSoon": "Скоро",
  "product.comingSoonSub": "Страница товара готовится. Загляните позже.",
  "footer.tagline": "Товарное направление платформы ClickShare — сорсинг, дропшиппинг и фулфилмент в одном месте.",
  "footer.explore": "Каталог",
  "footer.company": "Компания",
  "footer.legal": "Правовое",
  "footer.about": "О нас",
  "footer.services": "Услуги",
  "footer.faq": "Вопросы",
  "footer.contact": "Контакты",
  "footer.terms": "Условия сервиса",
  "footer.privacy": "Конфиденциальность",
  "footer.startSelling": "Начать продавать",
  "footer.rights": "Все права защищены.",
  "theme.light": "Светлая",
  "theme.dark": "Тёмная",
  "error.title": "Не удалось загрузить каталог",
  "error.body": "Это наша проблема, не ваша. Обновите страницу через минуту.",
};

const DICTS: Record<Locale, Record<MessageKey, string>> = { en, ar, ru };

export function isLocale(v: unknown): v is Locale {
  return v === "en" || v === "ar" || v === "ru";
}

interface I18nContextValue {
  locale: Locale;
  dir: "ltr" | "rtl";
  setLocale: (l: Locale) => void;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
}

const I18nContext = React.createContext<I18nContextValue | null>(null);

// ── Locale store (module-level, useSyncExternalStore-backed) ─────────────────
// The right primitive for external state like localStorage: the server
// snapshot is always "en" (the SSR/SEO baseline), and React swaps to the
// stored locale in the post-hydration pass — no setState-in-effect, no
// hydration mismatch, no flash (the pre-paint script in layout.tsx already
// set <html lang dir>).
let currentLocale: Locale = "en";
if (typeof window !== "undefined") {
  try {
    const stored = localStorage.getItem(LOCALE_KEY);
    if (isLocale(stored)) currentLocale = stored;
  } catch {
    /* storage unavailable — stay on en */
  }
}
const localeListeners = new Set<() => void>();
const subscribeLocale = (cb: () => void) => {
  localeListeners.add(cb);
  return () => localeListeners.delete(cb);
};
const getLocale = () => currentLocale;
const getServerLocale = (): Locale => "en";

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const locale = React.useSyncExternalStore(
    subscribeLocale,
    getLocale,
    getServerLocale,
  );

  const setLocale = React.useCallback((l: Locale) => {
    currentLocale = l;
    try {
      localStorage.setItem(LOCALE_KEY, l);
    } catch {
      /* best-effort */
    }
    document.documentElement.lang = l;
    document.documentElement.dir = l === "ar" ? "rtl" : "ltr";
    localeListeners.forEach((cb) => cb());
  }, []);

  const t = React.useCallback(
    (key: MessageKey, vars?: Record<string, string | number>) => {
      let msg: string = DICTS[locale][key] ?? en[key];
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          msg = msg.replace(`{${k}}`, String(v));
        }
      }
      return msg;
    },
    [locale],
  );

  const value = React.useMemo<I18nContextValue>(
    () => ({ locale, dir: locale === "ar" ? "rtl" : "ltr", setLocale, t }),
    [locale, setLocale, t],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = React.useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside <I18nProvider>");
  return ctx;
}
