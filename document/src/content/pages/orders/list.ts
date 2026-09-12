import type { DocPage } from "../../types";

const W = 1785;
const H = 1254;

const page: DocPage = {
  slug: "orders/list",
  title: { en: "The orders table", ar: "جدول الطلبات" },
  summary: {
    en: "Every order you've received, five ways to filter it, and a quick look inside one.",
    ar: "كل طلب استلمته، وخمس طرق لفلترته، ونظرة سريعة داخل أي طلب.",
  },
  source: ["frontend/src/app/(dash)/orders/page.tsx", "frontend/src/app/(dash)/orders/OrderQuickView.tsx"],
  blocks: [
    {
      kind: "split",
      shot: {
        src: "orders/list.png",
        width: W,
        height: H,
        alt: { en: "The orders table, showing client, product, status and call columns.", ar: "جدول الطلبات، ويظهر أعمدة العميل والمنتج والحالة والمكالمات." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Client, product, status, call count, created and modified dates. Defaults to ==this month== — widen the date filter for older orders.",
            ar: "العميل والمنتج والحالة وعدد المكالمات وتاريخا الإنشاء والتعديل. تعرض ==هذا الشهر== افتراضيًا — وسّع فلتر التاريخ لطلبات أقدم.",
          },
        },
      ],
    },

    { kind: "h", level: 2, id: "views", text: { en: "The five views", ar: "العروض الخمسة" } },
    {
      kind: "table",
      head: [{ en: "View", ar: "العرض" }, { en: "Shows", ar: "يعرض" }],
      rows: [
        [{ en: "**All**", ar: "**الكل**" }, { en: "Every order, any status.", ar: "كل طلب، أيًا كانت حالته." }],
        [{ en: "**Pending**", ar: "**قيد الانتظار**" }, { en: "Not yet confirmed by a call.", ar: "لم يُؤكَّد بعد عبر مكالمة." }],
        [{ en: "**Shipping**", ar: "**الشحن**" }, { en: "Confirmed and moving toward the buyer.", ar: "مؤكَّد وفي طريقه للمشتري." }],
        [{ en: "**Delivered**", ar: "**تم التسليم**" }, { en: "Paid at the door.", ar: "تم الدفع عند الباب." }],
        [{ en: "**Returned**", ar: "**مرتجع**" }, { en: "Came back, undelivered.", ar: "عاد دون تسليم." }],
      ],
    },
    {
      kind: "shot",
      shot: {
        src: "orders/pending.png",
        width: W,
        height: H,
        alt: { en: "The orders table filtered to the Pending view.", ar: "جدول الطلبات مفلترًا لعرض قيد الانتظار." },
        caption: { en: "The Pending view — same table, one filter applied.", ar: "عرض قيد الانتظار — نفس الجدول، بفلتر واحد." },
      },
    },

    { kind: "h", level: 2, id: "quick-look", text: { en: "Looking at an order", ar: "النظر داخل طلب" } },
    {
      kind: "p",
      text: {
        en: "**View** opens a pop-up: the products on the order, its totals, its finance breakdown, and the client's contact details — editable. ~~No call log, no line editing~~ — those stay with the team working the order.",
        ar: "**عرض** يفتح نافذة منبثقة: منتجات الطلب وإجماليه وتفاصيله المالية وبيانات تواصل العميل — قابلة للتعديل. ~~لا سجل مكالمات ولا تعديل أسطر~~ — يبقى ذلك مع الفريق الذي يعمل على الطلب.",
      },
    },
  ],
};

export default page;
