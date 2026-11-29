import type { NavSection } from "./types";

/**
 * The sidebar tree — and the definition of this site's scope.
 *
 * SCOPE RULE: everything here is reachable by a MERCHANT. Nothing an admin,
 * an operator, a call-center agent or a finance user sees appears anywhere in
 * this documentation. The merchant's real navigation is a fixed, curated list
 * in the platform repo (`frontend/src/lib/nav.ts`, `MERCHANT_SECTIONS`) — not a
 * permission-filtered slice of the staff tree — so that file, and only that
 * file, decides what belongs here. When it gains a row, this gains a page.
 *
 * The marketplace sits under Products rather than in a section of its own,
 * because that is how a merchant reaches it: the Products list carries a
 * "Marketplace" button in its header and a "View" action on every row. It is a
 * separate application on its own domain, but it is not a separate journey.
 *
 * ONE PAGE PER SCREEN GROUP, NOT ONE PAGE PER ROUTE: several routes that are
 * one feature from where you sit — sign-in and sign-up, the three service
 * homepages, an order's five filtered views, wallet/invoices/bank accounts —
 * are written as a single page with a section per screen. A reader hunting
 * for "how do I get paid" should not have to guess whether that is the wallet
 * page, the invoices page or the bank accounts page; it is one page, Money.
 */
export const NAV: NavSection[] = [
  {
    key: "start",
    title: { en: "Getting started", ar: "البداية" },
    nodes: [
      {
        key: "overview",
        slug: "",
        title: { en: "What this platform is", ar: "ما هي هذه المنصة" },
      },
      {
        key: "access",
        slug: "start/access",
        title: { en: "Getting in", ar: "الدخول" },
      },
      {
        key: "dashboard",
        slug: "start/dashboard",
        title: { en: "Your dashboard", ar: "لوحة التحكم" },
      },
      {
        key: "services",
        slug: "start/services",
        title: { en: "The three services", ar: "الخدمات الثلاث" },
      },
    ],
  },

  {
    key: "products",
    title: { en: "Products", ar: "المنتجات" },
    nodes: [
      {
        key: "marketplace",
        slug: "marketplace",
        title: { en: "The marketplace", ar: "السوق" },
      },
      {
        key: "my-products",
        slug: "products/list",
        title: { en: "My products", ar: "منتجاتي" },
      },
      {
        key: "add-product",
        slug: "products/add",
        title: { en: "Adding a product", ar: "إضافة منتج" },
      },
      {
        key: "manage-product",
        slug: "products/manage",
        title: { en: "Managing a product", ar: "إدارة منتج" },
      },
    ],
  },

  {
    key: "orders",
    title: { en: "Orders", ar: "الطلبات" },
    nodes: [
      {
        key: "orders-list",
        slug: "orders/list",
        title: { en: "The orders table", ar: "جدول الطلبات" },
      },
      {
        key: "orders-create",
        slug: "orders/create",
        title: { en: "Creating orders", ar: "إنشاء الطلبات" },
      },
    ],
  },

  {
    key: "reports",
    title: { en: "Reports", ar: "التقارير" },
    nodes: [
      {
        key: "reports-overview",
        slug: "reports/overview",
        title: { en: "Reports", ar: "التقارير" },
      },
    ],
  },

  {
    key: "stores",
    title: { en: "Stores", ar: "المتاجر" },
    nodes: [
      {
        key: "connect-a-store",
        slug: "stores/connect-a-store",
        title: { en: "Connecting a store", ar: "ربط متجر" },
      },
      {
        key: "landing-pages",
        slug: "stores/landing-pages",
        title: { en: "Landing pages", ar: "صفحات الهبوط" },
      },
      {
        key: "api-manager",
        slug: "stores/api-manager",
        title: { en: "API Manager", ar: "مدير الـ API" },
      },
    ],
  },

  {
    key: "finance",
    title: { en: "Money", ar: "المالية" },
    nodes: [
      {
        key: "money",
        slug: "money/wallet",
        title: { en: "Money", ar: "المالية" },
      },
    ],
  },

  {
    key: "account",
    title: { en: "Account", ar: "الحساب" },
    nodes: [
      {
        key: "account",
        slug: "account/profile",
        title: { en: "Your account", ar: "حسابك" },
      },
    ],
  },
  {
    key: "agency",
    title: { en: "Agency", ar: "الوكالة" },
    nodes: [
      {
        key: "agency-overview",
        slug: "agency/overview",
        title: { en: "How an agency works", ar: "كيف تعمل الوكالة" },
      },
    ],
  },
];

/** Every page slug in sidebar order — drives prev/next and the sitemap. */
export function flatSlugs(): string[] {
  const out: string[] = [];
  for (const section of NAV) {
    for (const node of section.nodes) {
      if (node.slug !== undefined) out.push(node.slug);
      for (const child of node.children ?? []) {
        if (child.slug !== undefined) out.push(child.slug);
      }
    }
  }
  return out;
}
