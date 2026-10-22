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
};

export function storeCopy(locale: LandingLocale): StoreCopy {
  return locale === "en" ? en : ar;
}

export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
}
