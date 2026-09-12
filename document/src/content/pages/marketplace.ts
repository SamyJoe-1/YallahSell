import type { DocPage } from "../types";

const W = 2160;
const H = 1350;

const page: DocPage = {
  slug: "marketplace",
  title: { en: "The marketplace", ar: "السوق" },
  summary: {
    en: "The public catalogue you sell from — browse it, filter it, open a product page.",
    ar: "الكتالوج العام الذي تبيع منه — تصفّحه وفلترة نتائجه وفتح صفحة منتج.",
  },
  source: ["products-frontend/src/app/**"],
  blocks: [
    {
      kind: "split",
      shot: {
        src: "marketplace/home.png",
        width: W,
        height: H,
        alt: { en: "The marketplace home page, showing categories and featured products.", ar: "الصفحة الرئيسية للسوق، وتظهر التصنيفات والمنتجات المميزة." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Reach it from ==Marketplace== on your Products page. It's a separate app, on its own domain, with no login required to browse.",
            ar: "تصل إليه من زر ==السوق== في صفحة المنتجات. إنه تطبيق منفصل على نطاقه الخاص، ولا يتطلب تسجيل دخول للتصفح.",
          },
        },
      ],
    },

    { kind: "h", level: 2, id: "browsing", text: { en: "Browsing and filtering", ar: "التصفح والفلترة" } },
    {
      kind: "split",
      side: "end",
      shot: {
        src: "marketplace/all-products.png",
        width: W,
        height: H,
        alt: { en: "The all-products grid with category, collection and country filters.", ar: "شبكة كل المنتجات مع فلاتر التصنيف والمجموعة والدولة." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "**All products** is the full grid. Narrow it by ==category==, ==collection== or ==country== — a country filter matters because stock and price differ per market.",
            ar: "**كل المنتجات** هي الشبكة الكاملة. ضيّقها حسب ==التصنيف== أو ==المجموعة== أو ==الدولة== — فلتر الدولة مهم لأن المخزون والسعر يختلفان لكل سوق.",
          },
        },
      ],
    },

    { kind: "h", level: 2, id: "product-page", text: { en: "A product page", ar: "صفحة المنتج" } },
    {
      kind: "p",
      text: {
        en: "Thumbnail, gallery, description, and price/stock/delivery time ==per country== you have it in. This is the same page a submitted product lands on once it goes live.",
        ar: "الصورة المصغّرة والمعرض والوصف والسعر والمخزون ومدة التوصيل ==لكل دولة== متوفر فيها. هذه نفس الصفحة التي يصل إليها منتجك عند نشره.",
      },
    },
  ],
};

export default page;
