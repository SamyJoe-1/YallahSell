import type { DocPage } from "../../types";

const W = 1785;
const H = 1254;

const page: DocPage = {
  slug: "products/list",
  title: { en: "My products", ar: "منتجاتي" },
  summary: {
    en: "Every product you've submitted, its markets, stock, price and status.",
    ar: "كل منتج أرسلته، مع أسواقه ومخزونه وسعره وحالته.",
  },
  source: ["frontend/src/app/(dash)/products/page.tsx"],
  blocks: [
    {
      kind: "split",
      shot: {
        src: "products/list.png",
        width: W,
        height: H,
        alt: {
          en: "The My products table, with columns for product, category, markets, stock, price, status and created date.",
          ar: "جدول منتجاتي، بأعمدة المنتج والتصنيف والأسواق والمخزون والسعر والحالة وتاريخ الإنشاء.",
        },
      },
      body: [
        {
          kind: "fields",
          rows: [
            {
              name: { en: "Markets", ar: "الأسواق" },
              desc: { en: "A flag per country the product is sold in.", ar: "علم لكل دولة يُباع فيها المنتج." },
            },
            {
              name: { en: "Stock", ar: "المخزون" },
              desc: { en: "Units available across every market, added together.", ar: "الوحدات المتاحة في كل الأسواق مجتمعة." },
            },
            {
              name: { en: "Status", ar: "الحالة" },
              desc: {
                en: "==Pending== (still in review), **Live** (on the marketplace) or **Hidden** (approved, not listed).",
                ar: "==قيد الانتظار== (لا يزال قيد المراجعة)، أو **منشور** (على السوق)، أو **مخفي** (معتمد وغير مُدرَج).",
              },
            },
          ],
        },
      ],
    },
    {
      kind: "note",
      tone: "info",
      title: { en: "Three actions per row", ar: "ثلاثة إجراءات لكل صف" },
      text: {
        en: "**Pricing** opens the sell-price and free-gift dialog, **Edit** opens the product's info, **Stock** opens its units — read-only, since moving stock is the platform's job. See [Managing a product](/en/products/manage).",
        ar: "**التسعير** يفتح حوار سعر البيع والهدية المجانية، و**تعديل** يفتح معلومات المنتج، و**المخزون** يفتح وحداته — للقراءة فقط، فتحريك المخزون مهمة المنصة. راجع [إدارة منتج](/ar/products/manage).",
      },
    },
  ],
};

export default page;
