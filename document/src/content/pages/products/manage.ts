import type { DocPage } from "../../types";

const page: DocPage = {
  slug: "products/manage",
  title: { en: "Managing a product", ar: "إدارة منتج" },
  summary: {
    en: "Three actions from My products: edit its info, set its price, check its stock.",
    ar: "ثلاثة إجراءات من منتجاتي: تعديل معلوماته، وضبط سعره، ومتابعة مخزونه.",
  },
  source: [
    "frontend/src/components/product/InformationPage.tsx",
    "frontend/src/app/(dash)/products/PricingDialog.tsx",
    "frontend/src/components/product/StockPage.tsx",
  ],
  blocks: [
    { kind: "h", level: 2, id: "edit", text: { en: "Edit", ar: "تعديل" } },
    {
      kind: "p",
      text: {
        en: "The same fields as [adding a product](/en/products/add) — title, description, category, thumbnail, gallery — plus the slug and search keywords. A change here goes back through review.",
        ar: "نفس حقول [إضافة منتج](/ar/products/add) — العنوان والوصف والتصنيف والصورة المصغّرة والمعرض — بالإضافة إلى الرابط وكلمات البحث. أي تغيير هنا يعيده لمراجعة جديدة.",
      },
    },

    { kind: "h", level: 2, id: "pricing", text: { en: "Pricing", ar: "التسعير" } },
    {
      kind: "p",
      text: {
        en: "One row per SKU (per country). Set the sell price — ==it can't drop below cost plus margin== — mark a SKU as a free gift, or pair it with another for cross-sell.",
        ar: "صف واحد لكل صنف (لكل دولة). اضبط سعر البيع — ==لا يمكن أن ينخفض عن التكلفة زائد الهامش== — أو ضع علامة هدية مجانية على صنف، أو اربطه بآخر للبيع المتقاطع.",
      },
    },

    { kind: "h", level: 2, id: "stock", text: { en: "Stock", ar: "المخزون" } },
    {
      kind: "p",
      text: {
        en: "Every SKU and the units it holds, per country. ~~Read-only~~ — you see the number, the platform's warehouse moves it.",
        ar: "كل صنف والوحدات المتوفرة منه، لكل دولة. ~~للقراءة فقط~~ — أنت ترى الرقم، ومستودع المنصة هو من يحرّكه.",
      },
    },
  ],
};

export default page;
