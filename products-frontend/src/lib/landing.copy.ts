import type { LandingLocale } from "./landing";

/**
 * Fixed chrome for the landing page — field labels, "Total", "Free".
 *
 * ── WHY THIS IS NOT `lib/i18n` ──────────────────────────────────────────────
 * The storefront's i18n resolves the VISITOR's language from localStorage and
 * lets them switch it. That is right for a catalogue and wrong here. A landing
 * page belongs to one merchant selling into one market: the Arabic page for a
 * Riyadh COD offer must stay Arabic even for a visitor who once browsed the
 * storefront in English, because the call-centre agent who will phone them
 * speaks Arabic and the merchant wrote the offer in Arabic. The same product
 * sold into two languages is TWO landing pages, each with its own URL, ad set
 * and phone script — not one page with a toggle.
 *
 * So the locale here comes from the page's own row and never from the client.
 * There is also no language switcher in the UI, deliberately: a customer who
 * flips the page to a language the confirmation call will not be conducted in
 * has been actively misled.
 *
 * Merchants may override a handful of these through `LandingPage.copy` (see
 * `LandingCopyKey`) — the ones that carry offer voice. The rest are structural
 * and stay ours, because a mistranslated "Total" is a dispute, not a style.
 */

export interface LandingCopy {
  orderTitle: string;
  orderPill: string;
  urgencyLabel: string;
  fullName: string;
  fullNamePlaceholder: string;
  phone: string;
  phonePlaceholder: string;
  city: string;
  cityPlaceholder: string;
  quantity: string;
  address: string;
  addressPlaceholder: string;
  paymentLabel: string;
  summaryItem: string;
  summaryShipping: string;
  free: string;
  total: string;
  submit: string;
  submitting: string;
  submitted: string;
  safeNote: string;
  chosen: string;
  outOfStock: string;
  tapHint: string;
  barNote: string;
  barCta: string;
  save: string;
  previous: string;
  next: string;
  required: string;
  phoneInvalid: string;
  orderFailed: string;
  reviewsTitle: string;
  colorGroup: string;
  // 083 — quantity offers, thank-you page, WhatsApp, store.
  offerTitle: string;
  /** Plain strings, never functions: this object crosses the server→client
      boundary as a prop, and a function cannot be serialised. */
  onePiece: string;
  /** `{n}` is replaced with the locale's digits. */
  pieces: string;
  bestValue: string;
  thanksTitle: string;
  thanksBody: string;
  orderNumber: string;
  thanksCall: string;
  chatWhatsapp: string;
  backToStore: string;
  keepShopping: string;
}

const ar: LandingCopy = {
  orderTitle: "أكمل طلبك",
  orderPill: "دقيقة واحدة",
  urgencyLabel: "سعر العرض ينتهي خلال",
  fullName: "الاسم الكامل",
  fullNamePlaceholder: "مثال: نورة العتيبي",
  phone: "رقم الجوال",
  phonePlaceholder: "5X XXX XXXX",
  city: "المدينة",
  cityPlaceholder: "اختر مدينتك",
  quantity: "الكمية",
  address: "العنوان",
  addressPlaceholder: "الحي، الشارع، رقم المبنى",
  paymentLabel: "طريقة الدفع",
  summaryItem: "المنتج",
  summaryShipping: "الشحن",
  free: "مجاني",
  total: "الإجمالي",
  submit: "تأكيد الطلب",
  submitting: "جارٍ الإرسال…",
  submitted: "تم إرسال طلبك ✓",
  safeNote: "بياناتك محفوظة ولا تُشارك مع أي جهة",
  chosen: "المختار",
  outOfStock: "غير متوفر",
  tapHint: "اضغط للطلب",
  barNote: "شحن مجاني",
  barCta: "اطلب الآن",
  save: "توفير",
  previous: "السابق",
  next: "التالي",
  required: "هذا الحقل مطلوب",
  phoneInvalid: "أدخل رقم جوال صحيح",
  orderFailed: "تعذّر إرسال الطلب. حاول مرة أخرى أو اتصل بنا.",
  reviewsTitle: "آراء المشترين",
  colorGroup: "اختر النوع",
  offerTitle: "اختر العرض",
  onePiece: "قطعة واحدة",
  pieces: "{n} قطع",
  bestValue: "الأوفر",
  thanksTitle: "شكراً لك! تم استلام طلبك",
  thanksBody: "سيتصل بك فريقنا قريباً لتأكيد الطلب وموعد التوصيل. الدفع عند الاستلام.",
  orderNumber: "رقم الطلب",
  thanksCall: "يرجى إبقاء جوالك متاحاً لاستقبال مكالمة التأكيد.",
  chatWhatsapp: "تواصل معنا عبر واتساب",
  backToStore: "العودة إلى المتجر",
  keepShopping: "تصفح منتجات أخرى",
};

const en: LandingCopy = {
  orderTitle: "Complete your order",
  orderPill: "1 minute",
  urgencyLabel: "Offer ends in",
  fullName: "Full name",
  fullNamePlaceholder: "e.g. Omar Haddad",
  phone: "Mobile number",
  phonePlaceholder: "5X XXX XXXX",
  city: "City",
  cityPlaceholder: "Choose your city",
  quantity: "Qty",
  address: "Address",
  addressPlaceholder: "Area, street, building",
  paymentLabel: "Payment method",
  summaryItem: "Item",
  summaryShipping: "Delivery",
  free: "Free",
  total: "Total",
  submit: "Place order",
  submitting: "Sending…",
  submitted: "Order received ✓",
  safeNote: "Your details stay with us, never shared",
  chosen: "Selected",
  outOfStock: "Out of stock",
  tapHint: "Tap to order",
  barNote: "free delivery",
  barCta: "Order now",
  save: "Save",
  previous: "Previous",
  next: "Next",
  required: "This field is required",
  phoneInvalid: "Enter a valid mobile number",
  orderFailed: "We couldn't send your order. Please try again or call us.",
  reviewsTitle: "Buyer reviews",
  colorGroup: "Choose a variety",
  offerTitle: "Choose your offer",
  onePiece: "1 piece",
  pieces: "{n} pieces",
  bestValue: "Best value",
  thanksTitle: "Thank you! Your order is in",
  thanksBody: "Our team will call you shortly to confirm the order and delivery time. You pay on delivery.",
  orderNumber: "Order number",
  thanksCall: "Please keep your phone close for the confirmation call.",
  chatWhatsapp: "Chat with us on WhatsApp",
  backToStore: "Back to the store",
  keepShopping: "See more products",
};

const DICTS: Record<LandingLocale, LandingCopy> = { ar, en };

/** Page copy with the merchant's overrides folded in. */
export function landingCopy(
  locale: LandingLocale,
  overrides?: Partial<Record<string, string>> | null,
): LandingCopy {
  const base = DICTS[locale] ?? en;
  if (!overrides) return base;
  // Only defined keys win — a merchant who cleared a field gets our string
  // back rather than an empty label.
  const out = { ...base };
  for (const [k, v] of Object.entries(overrides)) {
    if (v && k in out && typeof (out as Record<string, unknown>)[k] === "string") {
      (out as Record<string, unknown>)[k] = v;
    }
  }
  return out;
}

export function landingDir(locale: LandingLocale): "rtl" | "ltr" {
  return locale === "ar" ? "rtl" : "ltr";
}
