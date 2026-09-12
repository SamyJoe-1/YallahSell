import type { DocPage } from "../../types";

const W = 1785;
const H = 1254;

const page: DocPage = {
  slug: "reports/overview",
  title: { en: "Reports", ar: "التقارير" },
  summary: {
    en: "Your numbers — orders, revenue and margin — and a separate ledger for stock movement.",
    ar: "أرقامك — الطلبات والإيرادات والهامش — وسجل منفصل لحركة المخزون.",
  },
  source: [
    "frontend/src/app/(dash)/reports/page.tsx",
    "frontend/src/app/(dash)/stock-management/page.tsx",
  ],
  blocks: [
    { kind: "h", level: 2, id: "analytics", text: { en: "Analytics", ar: "التحليلات" } },
    {
      kind: "split",
      shot: {
        src: "reports/overview.png",
        width: W,
        height: H,
        alt: { en: "The Reports page: stat cards, a trend chart, fulfilment mix and a market performance table.", ar: "صفحة التقارير: بطاقات إحصائية، ورسم اتجاه، ومزيج التنفيذ، وجدول أداء الأسواق." },
      },
      body: [
        {
          kind: "fields",
          rows: [
            { name: { en: "Stat cards", ar: "البطاقات الإحصائية" }, desc: { en: "Total, confirmed and delivered orders; revenue and margin — all on delivered orders.", ar: "إجمالي الطلبات والمؤكَّدة والمُسلَّمة؛ والإيراد والهامش — كلها على الطلبات المُسلَّمة." } },
            { name: { en: "Trend chart", ar: "رسم الاتجاه" }, desc: { en: "Orders, delivered or revenue over time — pick which.", ar: "الطلبات أو المُسلَّمة أو الإيراد عبر الزمن — اختر أيها." } },
            { name: { en: "Fulfilment mix", ar: "مزيج التنفيذ" }, desc: { en: "The split across processing, in transit, delivered, returned, cancelled.", ar: "التوزيع بين قيد المعالجة والشحن والتسليم والإرجاع والإلغاء." } },
            { name: { en: "Market performance", ar: "أداء الأسواق" }, desc: { en: "Per country: orders, delivery rate, return rate, margin, revenue.", ar: "لكل دولة: الطلبات، ومعدل التسليم، ومعدل الإرجاع، والهامش، والإيراد." } },
            { name: { en: "Top products", ar: "أفضل المنتجات" }, desc: { en: "Ranked the same way.", ar: "مرتبة بالطريقة نفسها." } },
          ],
        },
      ],
    },

    { kind: "h", level: 2, id: "stock", text: { en: "Stock management", ar: "إدارة المخزون" } },
    {
      kind: "split",
      side: "end",
      shot: {
        src: "reports/stock-management.png",
        width: W,
        height: H,
        alt: { en: "The Stock Management page: a movement ledger and a product roster.", ar: "صفحة إدارة المخزون: سجل حركة وقائمة منتجات." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Two tables: every stock move (date, SKU, order, quantity, stock after) and every SKU's current count. This is where [a product's stock](/en/products/manage) numbers come from.",
            ar: "جدولان: كل حركة مخزون (التاريخ والصنف والطلب والكمية والمخزون بعدها) وعدد كل صنف الحالي. من هنا تأتي أرقام [مخزون المنتج](/ar/products/manage).",
          },
        },
      ],
    },
  ],
};

export default page;
