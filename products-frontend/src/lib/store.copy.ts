import type { LandingLocale } from "./landing";

/**
 * Store chrome strings. Plain strings only (`{n}` placeholders): this object is
 * passed from server components to client components as a prop, and a
 * function cannot cross that boundary.
 */
export interface StoreCopy {
  home: string;
  allProducts: string;
  categories: string;
  search: string;
  searchPh: string;
  cart: string;
  yourCart: string;
  close: string;
  menu: string;
  addToCart: string;
  added: string;
  chooseOptions: string;
  buyNow: string;
  soldOut: string;
  viewCart: string;
  checkout: string;
  subtotal: string;
  shipping: string;
  free: string;
  calcAtCall: string;
  total: string;
  emptyCart: string;
  continueShopping: string;
  remove: string;
  qty: string;
  product: string;
  price: string;
  sortDefault: string;
  sortBest: string;
  sortNew: string;
  sortLow: string;
  sortHigh: string;
  results: string;
  noResults: string;
  description: string;
  reviews: string;
  noReviews: string;
  related: string;
  offerFor: string;
  save: string;
  freeDelivery: string;
  cod: string;
  codSub: string;
  billing: string;
  yourOrder: string;
  fullName: string;
  phone: string;
  city: string;
  cityPh: string;
  address: string;
  addressPh: string;
  payment: string;
  placeOrder: string;
  placing: string;
  required: string;
  phoneInvalid: string;
  agree: string;
  stepCart: string;
  stepCheckout: string;
  stepDone: string;
  thanksTitle: string;
  thanksBody: string;
  orderNo: string;
  chat: string;
  followUs: string;
  shopLinks: string;
  helpLinks: string;
  contact: string;
  rights: string;
  otherCountry: string;
  replaceCart: string;
  keepCart: string;
  whatsappUs: string;
  share: string;
  breadcrumbHome: string;
  customerReviews: string;
  variety: string;
  /* 087 — theme chrome */
  viewAll: string;
  backToTop: string;
  language: string;
  account: string;
  bestSellerTag: string;
  inclTax: string;
  details: string;
  shopNow: string;
  prev: string;
  next: string;
  offPct: string;
  /* 089 — content blocks */
  cdDays: string;
  cdHours: string;
  cdMins: string;
  cdSecs: string;
  faqTitle: string;
  brandsTitle: string;
  /* 103 — trust & safety */
  privacy: string;
  privacyTitle: string;
  privacyBody: string[];
  report: string;
  reportTitle: string;
  reportIntro: string;
  reportReason: string;
  reportReasons: Record<"phishing" | "counterfeit" | "scam" | "illegal" | "other", string>;
  reportDetails: string;
  reportContact: string;
  reportSend: string;
  reportSending: string;
  reportThanks: string;
}

const ar: StoreCopy = {
  home: "الرئيسية",
  allProducts: "كل المنتجات",
  categories: "الأقسام",
  search: "بحث",
  searchPh: "البحث عن المنتجات",
  cart: "السلة",
  yourCart: "عربة التسوق",
  close: "إغلاق",
  menu: "القائمة",
  addToCart: "إضافة إلى السلة",
  added: "تمت الإضافة ✓",
  chooseOptions: "اختر النوع",
  buyNow: "اشتري الآن",
  soldOut: "نفدت الكمية",
  viewCart: "عرض السلة",
  checkout: "إتمام الطلب",
  subtotal: "المجموع",
  shipping: "الشحن",
  free: "مجاني",
  calcAtCall: "يُحدد عند التأكيد",
  total: "الإجمالي",
  emptyCart: "سلة التسوق فارغة",
  continueShopping: "متابعة التسوق",
  remove: "إزالة",
  qty: "الكمية",
  product: "المنتج",
  price: "السعر",
  sortDefault: "الترتيب الافتراضي",
  sortBest: "الأكثر مبيعاً",
  sortNew: "الأحدث",
  sortLow: "السعر: من الأقل للأعلى",
  sortHigh: "السعر: من الأعلى للأقل",
  results: "{n} منتج",
  noResults: "لا توجد منتجات مطابقة",
  description: "الوصف",
  reviews: "المراجعات",
  noReviews: "لا توجد مراجعات بعد",
  related: "منتجات ذات صلة",
  offerFor: "{n} قطع بـ {p}",
  save: "وفّر",
  freeDelivery: "شحن مجاني",
  cod: "الدفع عند الاستلام",
  codSub: "ادفع نقداً عند وصول طلبك",
  billing: "تفاصيل الفاتورة",
  yourOrder: "طلبك",
  fullName: "الاسم كاملاً",
  phone: "رقم الجوال",
  city: "المدينة",
  cityPh: "اختر مدينتك",
  address: "العنوان",
  addressPh: "الحي، الشارع، رقم المبنى",
  payment: "طريقة الدفع",
  placeOrder: "تأكيد الطلب",
  placing: "جارٍ إرسال الطلب…",
  required: "هذا الحقل مطلوب",
  phoneInvalid: "أدخل رقم جوال صحيح",
  agree: "سيتم استخدام بياناتك لمعالجة طلبك والتواصل معك لتأكيده.",
  stepCart: "عربة التسوق",
  stepCheckout: "إتمام الطلب",
  stepDone: "اكتمال الطلب",
  thanksTitle: "شكراً لك! تم استلام طلبك",
  thanksBody: "سيتصل بك فريقنا قريباً لتأكيد الطلب وموعد التوصيل. الدفع عند الاستلام.",
  orderNo: "رقم الطلب",
  chat: "تواصل معنا",
  followUs: "تابعنا",
  shopLinks: "تسوق",
  helpLinks: "روابط مهمة",
  contact: "تواصل معنا",
  rights: "جميع الحقوق محفوظة",
  otherCountry: "سلتك تحتوي منتجات من بلد آخر. هل تريد إفراغها وإضافة هذا المنتج؟",
  replaceCart: "إفراغ وإضافة",
  keepCart: "إلغاء",
  whatsappUs: "اسألنا عبر واتساب",
  share: "مشاركة",
  breadcrumbHome: "الرئيسية",
  customerReviews: "آراء العملاء",
  variety: "النوع",
  viewAll: "عرض الكل",
  backToTop: "العودة إلى أعلى",
  language: "اللغة: العربية",
  account: "حسابي",
  bestSellerTag: "الأكثر مبيعاً",
  inclTax: "السعر شامل الضريبة",
  details: "التفاصيل",
  shopNow: "تسوق الآن",
  prev: "السابق",
  next: "التالي",
  offPct: "خصم {n}%",
  cdDays: "يوم",
  cdHours: "ساعة",
  cdMins: "دقيقة",
  cdSecs: "ثانية",
  faqTitle: "الأسئلة الشائعة",
  brandsTitle: "تسوق حسب الماركة",
  privacy: "سياسة الخصوصية",
  privacyTitle: "سياسة الخصوصية",
  privacyBody: [
    "يجمع {store} اسمك ورقم هاتفك ومدينتك وعنوانك فقط عند إرسال طلب، وذلك لتأكيد الطلب وتوصيله وتحصيل قيمته عند الاستلام.",
    "قد تُحفَظ بيانات النموذج إذا بدأت الطلب ولم تكمله، ليتمكن المتجر من التواصل معك بشأنه. تُحذف هذه البيانات تلقائياً بعد 180 يوماً.",
    "تُشارَك بياناتك فقط مع جهات التنفيذ والشحن اللازمة لتوصيل طلبك، ولا تُباع لأي طرف.",
    "قد يستخدم المتجر أدوات قياس الإعلانات (مثل Meta أو TikTok) لقياس أداء حملاته.",
    "لطلب الاطلاع على بياناتك أو حذفها، تواصل مع المتجر عبر بيانات التواصل في أسفل الصفحة.",
  ],
  report: "الإبلاغ عن هذا المتجر",
  reportTitle: "الإبلاغ عن متجر",
  reportIntro: "إذا كان هذا المتجر احتيالياً أو يبيع منتجات مقلدة أو مخالفة، أخبرنا وسنراجعه.",
  reportReason: "سبب البلاغ",
  reportReasons: {
    phishing: "انتحال أو تصيّد",
    counterfeit: "منتجات مقلدة",
    scam: "احتيال (طلب لم يصل، دفع مسبق…)",
    illegal: "منتجات ممنوعة أو مخالفة",
    other: "سبب آخر",
  },
  reportDetails: "التفاصيل (اختياري)",
  reportContact: "بريدك الإلكتروني للمتابعة (اختياري)",
  reportSend: "إرسال البلاغ",
  reportSending: "جارٍ الإرسال…",
  reportThanks: "شكراً، وصلنا بلاغك وسيتم مراجعته.",
};

const en: StoreCopy = {
  home: "Home",
  allProducts: "All products",
  categories: "Categories",
  search: "Search",
  searchPh: "Search products",
  cart: "Cart",
  yourCart: "Shopping cart",
  close: "Close",
  menu: "Menu",
  addToCart: "Add to cart",
  added: "Added ✓",
  chooseOptions: "Choose options",
  buyNow: "Buy now",
  soldOut: "Sold out",
  viewCart: "View cart",
  checkout: "Checkout",
  subtotal: "Subtotal",
  shipping: "Shipping",
  free: "Free",
  calcAtCall: "Confirmed on the call",
  total: "Total",
  emptyCart: "Your cart is empty",
  continueShopping: "Continue shopping",
  remove: "Remove",
  qty: "Qty",
  product: "Product",
  price: "Price",
  sortDefault: "Default sorting",
  sortBest: "Best selling",
  sortNew: "Newest",
  sortLow: "Price: low to high",
  sortHigh: "Price: high to low",
  results: "{n} products",
  noResults: "No matching products",
  description: "Description",
  reviews: "Reviews",
  noReviews: "No reviews yet",
  related: "Related products",
  offerFor: "{n} for {p}",
  save: "Save",
  freeDelivery: "Free delivery",
  cod: "Cash on delivery",
  codSub: "Pay in cash when your order arrives",
  billing: "Billing details",
  yourOrder: "Your order",
  fullName: "Full name",
  phone: "Mobile number",
  city: "City",
  cityPh: "Choose your city",
  address: "Address",
  addressPh: "Area, street, building",
  payment: "Payment method",
  placeOrder: "Place order",
  placing: "Placing your order…",
  required: "This field is required",
  phoneInvalid: "Enter a valid mobile number",
  agree: "Your details are used to process your order and call you to confirm it.",
  stepCart: "Shopping cart",
  stepCheckout: "Checkout",
  stepDone: "Order complete",
  thanksTitle: "Thank you! Your order is in",
  thanksBody: "Our team will call you shortly to confirm the order and delivery time. You pay on delivery.",
  orderNo: "Order number",
  chat: "Chat with us",
  followUs: "Follow us",
  shopLinks: "Shop",
  helpLinks: "Useful links",
  contact: "Contact us",
  rights: "All rights reserved",
  otherCountry: "Your cart has products from another country. Empty it and add this product?",
  replaceCart: "Empty & add",
  keepCart: "Cancel",
  whatsappUs: "Ask us on WhatsApp",
  share: "Share",
  breadcrumbHome: "Home",
  customerReviews: "Customer reviews",
  variety: "Variety",
  viewAll: "View all",
  backToTop: "Back to top",
  language: "Language: English",
  account: "My account",
  bestSellerTag: "Best seller",
  inclTax: "Price includes VAT",
  details: "Details",
  shopNow: "Shop now",
  prev: "Previous",
  next: "Next",
  offPct: "{n}% OFF",
  cdDays: "Days",
  cdHours: "Hours",
  cdMins: "Mins",
  cdSecs: "Secs",
  faqTitle: "Frequently asked questions",
  brandsTitle: "Shop by brand",
  privacy: "Privacy policy",
  privacyTitle: "Privacy policy",
  privacyBody: [
    "{store} collects only your name, phone number, city and address when you place an order, to confirm it, deliver it and collect payment on delivery.",
    "If you start an order and do not finish it, the form details may be kept so the store can contact you about it. They are deleted automatically after 180 days.",
    "Your details are shared only with the fulfilment and delivery partners needed to deliver your order, and are never sold.",
    "The store may use advertising measurement tools (such as Meta or TikTok) to measure its campaigns.",
    "To see or delete your data, contact the store using the details at the bottom of the page.",
  ],
  report: "Report this store",
  reportTitle: "Report a store",
  reportIntro: "If this store is fraudulent, sells counterfeit or prohibited goods, tell us and we will review it.",
  reportReason: "Reason",
  reportReasons: {
    phishing: "Impersonation / phishing",
    counterfeit: "Counterfeit products",
    scam: "Scam (order never arrived, prepayment…)",
    illegal: "Prohibited or illegal products",
    other: "Something else",
  },
  reportDetails: "Details (optional)",
  reportContact: "Your email for follow-up (optional)",
  reportSend: "Send report",
  reportSending: "Sending…",
  reportThanks: "Thank you — your report was received and will be reviewed.",
};

export function storeCopy(locale: LandingLocale): StoreCopy {
  return locale === "en" ? en : ar;
}

export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
}
