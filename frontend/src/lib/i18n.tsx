"use client";

/**
 * In-house i18n — deliberately dependency-free (doctrine §2.4: no new deps
 * without approval).
 *
 * TWO SOURCES OF TRUTH, on purpose:
 *  - The DASHBOARD is auth-gated, so URL-based locales buy it no SEO. Its
 *    locale persists like the theme (localStorage + the pre-paint script in the
 *    root layout, which sets <html lang dir> before hydration to avoid flicker).
 *  - The PUBLIC SITE serves Arabic from `/ar/*`, because a language with no URL
 *    cannot be indexed. There the URL wins, via `forcedLocale` below.
 *
 * See `lib/marketing/routes.ts` for the URL scheme and the hreflang contract.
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
  "nav.content": "Content",
  "nav.categories": "Categories",
  "nav.collections": "Collections",
  "nav.banners": "Banners",
  "nav.archive": "Archive",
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
  "nav.accessControl": "Access Control",
  "nav.roles": "Roles",
  "nav.appLogs": "Application logs",
  "nav.perfLogs": "Performance logs",
  "nav.cache": "Cache management",
  "nav.settings": "Settings",
  "nav.myAccount": "My account",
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

  // Admin lists: the DataTable framework + every list page built on it.
  "table.filters": "Filters",
  "table.export": "Export",
  "table.search": "Search",
  "empty.title": "Nothing here yet",
  "empty.body": "Once records are added they will appear in this list.",
  "empty.filteredTitle": "No results match your filters",
  "empty.filteredBody": "Try widening the date range or removing a filter, or check back later.",
  "common.error": "Something went wrong. Please try again.",
  "wip.title": "This form is being built",
  "wip.body": "Product creation spans varieties, per-country offers and SKU pricing — it lands as its own step-by-step form.",
  "common.save": "Save",
  "confirm.deleteTitle": "Delete this record?",
  "confirm.deleteBody": "This cannot be undone.",
  "table.actions": "Actions",
  "table.selectAll": "Select all rows on this page",
  "table.selectRow": "Select row",
  "table.bulkActions": "Bulk actions ({n})",
  "table.clearAll": "Clear filters",
  "table.removeFilter": "Remove this filter",
  "table.apply": "Apply",
  "table.any": "Any",
  "table.searchOptions": "Search options…",
  "table.noOptions": "No matching options",
  "table.dateRange": "Date range",
  "table.dateFrom": "From",
  "table.dateTo": "To",
  "table.empty": "Nothing to show",
  "table.range": "Showing {from}–{to} of {total}",
  "table.prev": "Previous page",
  "table.next": "Next page",
  "table.goToPage": "Go to page",
  "table.pageN": "Page {n}",
  "table.perPage": "Rows per page",
  "table.perPageN": "{n} / page",
  "table.loadFailed": "Could not load this list.",
  "table.date.today": "Today",
  "table.date.yesterday": "Yesterday",
  "table.date.this_week": "This week",
  "table.date.this_month": "This month",
  "table.date.this_year": "This year",
  "table.date.custom": "Custom range",
  "table.date.all": "All time",
  "common.close": "Close",
  "common.cancel": "Cancel",
  "common.yes": "Yes",
  "common.no": "No",
  "common.retry": "Retry",
  "export.matchingCount": "{n} rows match the current filters.",
  "export.progress": "{done} of {total} rows ({pct}%)",
  "export.ready": "Ready — {n} rows",
  "export.download": "Download",
  "export.working": "Preparing…",
  "export.failed": "The export could not be generated.",
  "export.timeout": "The export is taking too long. Narrow the filters and try again.",
  "export.downloadFailed": "The file could not be downloaded.",
  "nav.allUsers": "All users",
  "nav.merchants": "Merchants",
  "nav.operations": "Operations",
  "nav.finance": "Finance",
  "nav.stores": "Stores",
  // ── Stores → Integrations (015) ──────────────────────────────────────────
  "page.integrations": "Integrations",
  "act.addIntegration": "Add integration",
  "act.testConnection": "Test connection",
  "act.rotateUrl": "Regenerate URL",
  "act.copyUrl": "Copy URL",
  "col.integration": "Connection",
  "col.platform": "Platform",
  "col.market": "Market",
  "col.state": "State",
  "col.store": "Store",
  "col.received": "Orders received",
  "cell.pending": "Not verified",
  "cell.live": "Live",
  "cell.paused": "Paused",
  "type.shopify": "Shopify",
  "type.easyOrder": "EasyOrder",
  "type.custom": "Custom platform",
  "type.googleSheet": "Google Sheet",
  // The mapping editor. `intKey.*` mirrors the closed vocabulary in
  // backend/src/integrations/integration-keys.ts — the STORED keys are frozen
  // strings ("COD Amount"), these are only what a human reads.
  "intKey.reference": "Reference",
  "intKey.name": "Customer name",
  "intKey.phone": "Phone",
  "intKey.city": "City",
  "intKey.address": "Address",
  "intKey.codAmount": "COD amount",
  "intKey.store": "Store",
  "intKey.productDescription": "Product description",
  "intKey.area": "Area",
  "intKey.paymentType": "Payment type",
  "intKey.weight": "Weight",
  "intKey.date": "Order date",
  "intKey.sku": "SKU",
  "intKey.pieces": "Quantity",
  "intKey.price": "Unit price",
  "intKey.custom": "Custom field",
  "nav.countries": "Countries",
  "nav.allCountries": "All countries",
  "nav.exchangeRates": "Exchange rate",
  "nav.shippingLanes": "Shipping lanes",
  "nav.permissions": "Permissions",
  "page.users": "All users",
  "page.merchants": "Merchants",
  "page.operations": "Operations team",
  "page.finance": "Finance team",
  "page.products": "Products",
  "page.countries": "Countries",
  "page.rates": "Exchange rates",
  "page.lanes": "Shipping lanes",
  "page.roles": "Roles",
  "page.permissions": "Permissions",
  "act.addUser": "Add user",
  "act.addProduct": "Add product",
  "act.marketplace": "Marketplace",
  "act.addCountry": "Add country",
  "act.addLane": "Add lane",
  "act.addRole": "Add role",
  "act.addPermission": "Add permission",
  "act.edit": "Edit",
  "act.delete": "Delete",
  "act.view": "View",
  "col.id": "ID",
  "col.user": "User",
  "col.contact": "Contact",
  "col.roles": "Roles",
  "col.status": "Status",
  "col.country": "Country",
  "col.registered": "Registered",
  "col.product": "Product",
  "col.category": "Category",
  "col.markets": "Markets",
  "col.skus": "SKUs",
  "col.stock": "Stock",
  "col.price": "From price",
  "col.listed": "Listed",
  "col.created": "Created",
  "col.code": "Code",
  "col.currency": "Currency",
  "col.ratePerUsd": "Per 1 USD",
  "col.usdPerUnit": "In USD",
  "col.fee": "Fulfillment fee",
  "col.products": "Products",
  "col.lanesIn": "Inbound lanes",
  "col.active": "Active",
  "col.destination": "Destination",
  "col.shipsFrom": "Ships from",
  "col.origins": "Origins",
  "col.health": "Health",
  "col.role": "Role",
  "col.scope": "Scope",
  "col.users": "Users",
  "col.permissions": "Permissions",
  "col.sections": "Sections",
  "col.permission": "Permission",
  "col.section": "Section",
  "col.description": "Description",
  "col.usage": "Usage",
  "cell.hidden": "Hidden",
  "cell.system": "System",
  "cell.unused": "Unused",
  "cell.unreachable": "Unreachable",
  "cell.noDomestic": "No domestic lane",
  "cell.ok": "OK",
  "cell.domestic": "Domestic",
  "cell.overrides": "{n} overrides",
  "cell.dispatch": "Dispatch",
  "cell.delivery": "Delivery",
  "cell.days": "days",
  "cell.skusPinned": "{n} SKUs",

  // ── Sale type (012) ────────────────────────────────────────────────────────
  "col.saleType": "Sale type",
  "col.merchant": "Merchant",
  "cell.dropshipping": "Drop-shipping",
  "cell.wholesale": "Wholesale",

  // ── Finance · Profile Fees ─────────────────────────────────────────────────
  "nav.profileFees": "Profile fees",
  "page.profileFees": "Profile fees",
  "act.addProfileFee": "Add profile",
  "col.profile": "Profile",
  "col.operation": "Operation",
  "col.visibility": "Visibility",
  "col.services": "Services",
  "col.fees": "Fees",
  "op.callCenter": "Call center",
  "op.logistic": "Logistics",
  "op.fullOperation": "Full operation",
  "cell.publicProfile": "Public",
  "cell.privateProfile": "Private",
  "cell.payment": "Payment",
  "cell.inventory": "Inventory",
  "cell.feeLines": "{n} priced",
  "cell.noFees": "Nothing priced",
  "form.profileName": "Profile name",
  "form.profileNameHint": "What operators pick it by, e.g. \"Call Center — Morocco\"",
  "form.visibilityHint": "Public profiles are offered to everyone. Private ones are for a single client.",
  "form.paymentHint": "This profile collects payment on delivery",
  "form.inventoryHint": "This profile stores the client's stock",
  "form.lockedByCallCenter": "Not available on a call-center profile",
  "form.feesCallCenter": "Call center fees",
  "form.feesLogistic": "Logistics fees",
  "form.feeGroupHint": "Tick what this profile charges for, then set the amount.",
  "form.pickAmount": "Amount",

  // The billable events. Keys mirror `fee-options.ts` labelKey — adding a fee
  // there means adding its line here, and nothing else.
  "fee.orderHandling": "Per order handling",
  "fee.orderConfirmed": "Per confirmed order",
  "fee.orderUpsell": "Per up-sell",
  "fee.orderCrosssell": "Per cross-sell",
  "fee.contactCall": "Per call",
  "fee.contactEmail": "Per email",
  "fee.contactWhatsapp": "Per WhatsApp",
  "fee.orderFulfilled": "Per fulfilled order",
  "fee.orderDelivered": "Per delivered order",
  "fee.orderReturned": "Per returned order",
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
  "nav.content": "المحتوى",
  "nav.categories": "الفئات",
  "nav.collections": "المجموعات",
  "nav.banners": "البانرات",
  "nav.archive": "الأرشيف",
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
  "nav.accessControl": "التحكم بالصلاحيات",
  "nav.roles": "الأدوار",
  "nav.appLogs": "سجلات التطبيق",
  "nav.perfLogs": "سجلات الأداء",
  "nav.cache": "إدارة الذاكرة المؤقتة",
  "nav.settings": "الإعدادات",
  "nav.myAccount": "حسابي",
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

  "table.filters": "التصفية",
  "table.export": "تصدير",
  "table.search": "بحث",
  "empty.title": "لا يوجد شيء بعد",
  "empty.body": "بمجرد إضافة السجلات ستظهر في هذه القائمة.",
  "empty.filteredTitle": "لا توجد نتائج مطابقة للتصفية",
  "empty.filteredBody": "جرّب توسيع النطاق الزمني أو إزالة أحد الفلاتر، أو تحقّق لاحقًا.",
  "common.error": "حدث خطأ ما. يرجى المحاولة مرة أخرى.",
  "wip.title": "هذا النموذج قيد الإنشاء",
  "wip.body": "إنشاء المنتج يشمل الخصائص وعروض الدول وتسعير الأصناف — سيصدر كنموذج متعدد الخطوات.",
  "common.save": "حفظ",
  "confirm.deleteTitle": "حذف هذا السجل؟",
  "confirm.deleteBody": "لا يمكن التراجع عن هذا الإجراء.",
  "table.actions": "إجراءات",
  "table.selectAll": "تحديد كل الصفوف في هذه الصفحة",
  "table.selectRow": "تحديد الصف",
  "table.bulkActions": "إجراءات جماعية ({n})",
  "table.clearAll": "مسح التصفية",
  "table.removeFilter": "إزالة هذا الفلتر",
  "table.apply": "تطبيق",
  "table.any": "الكل",
  "table.searchOptions": "بحث في الخيارات…",
  "table.noOptions": "لا توجد خيارات مطابقة",
  "table.dateRange": "النطاق الزمني",
  "table.dateFrom": "من",
  "table.dateTo": "إلى",
  "table.empty": "لا توجد بيانات",
  "table.range": "عرض {from}–{to} من {total}",
  "table.prev": "الصفحة السابقة",
  "table.next": "الصفحة التالية",
  "table.goToPage": "الانتقال إلى صفحة",
  "table.pageN": "صفحة {n}",
  "table.perPage": "صفوف لكل صفحة",
  "table.perPageN": "{n} / صفحة",
  "table.loadFailed": "تعذّر تحميل هذه القائمة.",
  "table.date.today": "اليوم",
  "table.date.yesterday": "أمس",
  "table.date.this_week": "هذا الأسبوع",
  "table.date.this_month": "هذا الشهر",
  "table.date.this_year": "هذه السنة",
  "table.date.custom": "نطاق مخصص",
  "table.date.all": "كل الفترات",
  "common.close": "إغلاق",
  "common.cancel": "إلغاء",
  "common.yes": "نعم",
  "common.no": "لا",
  "common.retry": "إعادة المحاولة",
  "export.matchingCount": "{n} صف مطابق لعوامل التصفية الحالية.",
  "export.progress": "{done} من {total} صف ({pct}%)",
  "export.ready": "جاهز — {n} صف",
  "export.download": "تنزيل",
  "export.working": "جارٍ التحضير…",
  "export.failed": "تعذّر إنشاء ملف التصدير.",
  "export.timeout": "استغرق التصدير وقتًا طويلًا. ضيّق نطاق التصفية وحاول مجددًا.",
  "export.downloadFailed": "تعذّر تنزيل الملف.",
  "nav.allUsers": "كل المستخدمين",
  "nav.merchants": "التجّار",
  "nav.operations": "العمليات",
  "nav.finance": "المالية",
  "nav.stores": "المتاجر",
  "page.integrations": "التكاملات",
  "act.addIntegration": "إضافة تكامل",
  "act.testConnection": "اختبار الاتصال",
  "act.rotateUrl": "إنشاء رابط جديد",
  "act.copyUrl": "نسخ الرابط",
  "col.integration": "الاتصال",
  "col.platform": "المنصة",
  "col.market": "السوق",
  "col.state": "الحالة",
  "col.store": "المتجر",
  "col.received": "الطلبات المستلمة",
  "cell.pending": "غير مُوثّق",
  "cell.live": "نشط",
  "cell.paused": "متوقف",
  "type.shopify": "شوبيفاي",
  "type.easyOrder": "إيزي أوردر",
  "type.custom": "منصة مخصصة",
  "type.googleSheet": "جوجل شيت",
  "intKey.reference": "الرقم المرجعي",
  "intKey.name": "اسم العميل",
  "intKey.phone": "الهاتف",
  "intKey.city": "المدينة",
  "intKey.address": "العنوان",
  "intKey.codAmount": "قيمة الدفع عند الاستلام",
  "intKey.store": "المتجر",
  "intKey.productDescription": "وصف المنتج",
  "intKey.area": "المنطقة",
  "intKey.paymentType": "طريقة الدفع",
  "intKey.weight": "الوزن",
  "intKey.date": "تاريخ الطلب",
  "intKey.sku": "رمز المنتج",
  "intKey.pieces": "الكمية",
  "intKey.price": "سعر الوحدة",
  "intKey.custom": "حقل مخصص",
  "nav.countries": "الدول",
  "nav.allCountries": "كل الدول",
  "nav.exchangeRates": "سعر الصرف",
  "nav.shippingLanes": "مسارات الشحن",
  "nav.permissions": "الأذونات",
  "page.users": "كل المستخدمين",
  "page.merchants": "التجّار",
  "page.operations": "فريق العمليات",
  "page.finance": "فريق المالية",
  "page.products": "المنتجات",
  "page.countries": "الدول",
  "page.rates": "أسعار الصرف",
  "page.lanes": "مسارات الشحن",
  "page.roles": "الأدوار",
  "page.permissions": "الأذونات",
  "act.addUser": "إضافة مستخدم",
  "act.addProduct": "إضافة منتج",
  "act.marketplace": "المتجر",
  "act.addCountry": "إضافة دولة",
  "act.addLane": "إضافة مسار",
  "act.addRole": "إضافة دور",
  "act.addPermission": "إضافة إذن",
  "act.edit": "تعديل",
  "act.delete": "حذف",
  "act.view": "عرض",
  "col.id": "المعرف",
  "col.user": "المستخدم",
  "col.contact": "التواصل",
  "col.roles": "الأدوار",
  "col.status": "الحالة",
  "col.country": "الدولة",
  "col.registered": "تاريخ التسجيل",
  "col.product": "المنتج",
  "col.category": "الفئة",
  "col.markets": "الأسواق",
  "col.skus": "الأصناف",
  "col.stock": "المخزون",
  "col.price": "السعر يبدأ من",
  "col.listed": "منشور",
  "col.created": "تاريخ الإنشاء",
  "col.code": "الرمز",
  "col.currency": "العملة",
  "col.ratePerUsd": "لكل 1 دولار",
  "col.usdPerUnit": "بالدولار",
  "col.fee": "رسوم التنفيذ",
  "col.products": "المنتجات",
  "col.lanesIn": "مسارات واردة",
  "col.active": "مفعّل",
  "col.destination": "الوجهة",
  "col.shipsFrom": "يشحن من",
  "col.origins": "نقاط الانطلاق",
  "col.health": "الحالة",
  "col.role": "الدور",
  "col.scope": "النطاق",
  "col.users": "المستخدمون",
  "col.permissions": "الأذونات",
  "col.sections": "الأقسام",
  "col.permission": "الإذن",
  "col.section": "القسم",
  "col.description": "الوصف",
  "col.usage": "الاستخدام",
  "cell.hidden": "مخفي",
  "cell.system": "نظامي",
  "cell.unused": "غير مستخدم",
  "cell.unreachable": "غير قابل للشحن إليها",
  "cell.noDomestic": "لا يوجد مسار محلي",
  "cell.ok": "سليم",
  "cell.domestic": "محلي",
  "cell.overrides": "{n} تجاوزات",
  "cell.dispatch": "التجهيز",
  "cell.delivery": "التوصيل",
  "cell.days": "أيام",
  "cell.skusPinned": "{n} صنف",

  "col.saleType": "نوع البيع",
  "col.merchant": "التاجر",
  "cell.dropshipping": "دروبشيبينغ",
  "cell.wholesale": "جملة",

  // ── المالية · ملفات الرسوم ─────────────────────────────────────────────────
  "nav.profileFees": "ملفات الرسوم",
  "page.profileFees": "ملفات الرسوم",
  "act.addProfileFee": "إضافة ملف",
  "col.profile": "الملف",
  "col.operation": "نوع الخدمة",
  "col.visibility": "الظهور",
  "col.services": "الخدمات",
  "col.fees": "الرسوم",
  "op.callCenter": "مركز الاتصال",
  "op.logistic": "الخدمات اللوجستية",
  "op.fullOperation": "الخدمة الكاملة",
  "cell.publicProfile": "عام",
  "cell.privateProfile": "خاص",
  "cell.payment": "التحصيل",
  "cell.inventory": "المخزون",
  "cell.feeLines": "{n} رسوم محددة",
  "cell.noFees": "لا توجد رسوم",
  "form.profileName": "اسم الملف",
  "form.profileNameHint": "الاسم الذي يختاره الموظفون، مثل «مركز الاتصال — المغرب»",
  "form.visibilityHint": "الملفات العامة متاحة للجميع، والخاصة مخصصة لعميل واحد فقط.",
  "form.paymentHint": "هذا الملف يتولى تحصيل المبلغ عند التسليم",
  "form.inventoryHint": "هذا الملف يخزّن بضاعة العميل",
  "form.lockedByCallCenter": "غير متاح في ملف مركز الاتصال",
  "form.feesCallCenter": "رسوم مركز الاتصال",
  "form.feesLogistic": "الرسوم اللوجستية",
  "form.feeGroupHint": "حدّد ما يُحتسب عليه هذا الملف، ثم اضبط المبلغ.",
  "form.pickAmount": "المبلغ",

  "fee.orderHandling": "عن كل طلب",
  "fee.orderConfirmed": "عن كل طلب مؤكَّد",
  "fee.orderUpsell": "عن كل بيع إضافي",
  "fee.orderCrosssell": "عن كل بيع متقاطع",
  "fee.contactCall": "عن كل مكالمة",
  "fee.contactEmail": "عن كل بريد إلكتروني",
  "fee.contactWhatsapp": "عن كل رسالة واتساب",
  "fee.orderFulfilled": "عن كل طلب مُجهَّز",
  "fee.orderDelivered": "عن كل طلب مُسلَّم",
  "fee.orderReturned": "عن كل طلب مُرتجَع",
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
  t: Translate;
  setLocale: (locale: Locale) => void;
}

/**
 * The translate function.
 *
 * `vars` interpolates `{name}` placeholders. Without it every caller formats
 * its own strings, which in an RTL-capable app means the Arabic word order is
 * decided by JavaScript concatenation instead of by the translator — the exact
 * thing a message catalogue exists to prevent.
 */
export type Translate = (
  key: MessageKey,
  vars?: Record<string, string | number>,
) => string;

const I18nContext = React.createContext<I18nContextValue | null>(null);

export function LocaleProvider({
  children,
  forcedLocale,
}: {
  children: React.ReactNode;
  /**
   * Pins the locale to the URL instead of localStorage.
   *
   * The public site serves Arabic from `/ar/*`, and on those routes the URL is
   * the truth: a visitor who arrives from a search result at `/ar/about` must
   * see Arabic no matter what a previous session stored, or the page they
   * landed on is not the page that was indexed. `setLocale` still writes the
   * preference through, so the choice survives into the dashboard (which has
   * no locale URLs and reads localStorage as before).
   */
  forcedLocale?: Locale;
}) {
  const [stored, setLocaleState] = React.useState<Locale>(readStoredLocale);
  const locale = forcedLocale ?? stored;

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
    // Under `forcedLocale` this only records the preference — the rendered
    // locale changes when the caller navigates to the other URL.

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
      t: (key, vars) => {
        const raw = DICTS[locale][key] ?? en[key] ?? key;
        if (!vars) return raw;
        // A placeholder with no matching var is left verbatim rather than
        // replaced with "undefined": a visible {count} is a bug report, an
        // "undefined" in the UI is a mystery.
        return raw.replace(/\{(\w+)\}/g, (m, name: string) =>
          name in vars ? String(vars[name]) : m,
        );
      },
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
