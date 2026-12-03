import type { DocPage } from "../../types";

const W = 1785;
const H = 1254;

const page: DocPage = {
  slug: "money/wallet",
  title: { en: "Money", ar: "المالية" },
  summary: {
    en: "Your balance, your withdrawal history, and the bank accounts you get paid into.",
    ar: "رصيدك وسجل السحب والحسابات البنكية التي تستلم عليها.",
  },
  source: [
    "frontend/src/app/(dash)/wallet/page.tsx",
    "frontend/src/app/(dash)/my-invoices/page.tsx",
    "frontend/src/app/(dash)/my-bank-accounts/page.tsx",
  ],
  blocks: [
    { kind: "h", level: 2, id: "wallet", text: { en: "Wallet", ar: "المحفظة" } },
    {
      kind: "split",
      shot: {
        src: "money/wallet.png",
        width: W,
        height: H,
        alt: { en: "The Wallet page: summary cards, a withdraw bar, and a ledger of amounts and statuses.", ar: "صفحة المحفظة: بطاقات ملخص، وشريط سحب، وسجل بالمبالغ والحالات." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Every settled order adds its share here. **Withdraw** requests it be sent to a bank account below; the ledger below that shows every entry's status.",
            ar: "كل طلب تمت تسويته يضيف حصته هنا. **سحب** يطلب إرسالها إلى حساب بنكي أدناه؛ ويعرض السجل تحته حالة كل عملية.",
          },
        },
      ],
    },

    { kind: "h", level: 2, id: "invoices", text: { en: "Invoices", ar: "الفواتير" } },
    {
      kind: "split",
      side: "end",
      shot: {
        src: "money/invoices.png",
        width: W,
        height: H,
        alt: { en: "The Invoices table: amount, status, source, proof and date.", ar: "جدول الفواتير: المبلغ والحالة والمصدر والإثبات والتاريخ." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Your withdrawal requests, one row each — amount, status, and a proof of payment once it's settled.",
            ar: "طلبات سحبك، صف لكل عملية — المبلغ والحالة، وإثبات الدفع بعد التسوية.",
          },
        },
      ],
    },

    { kind: "h", level: 2, id: "banks", text: { en: "Bank accounts", ar: "الحسابات البنكية" } },
    {
      kind: "split",
      shot: {
        src: "money/bank-accounts.png",
        width: W,
        height: H,
        alt: { en: "The Bank accounts table with bank name, account detail and a primary flag.", ar: "جدول الحسابات البنكية باسم البنك وبيانات الحساب وعلامة الحساب الأساسي." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Add as many as you like; ==one is marked Primary== — the account a withdrawal lands in by default.",
            ar: "أضف ما تشاء منها؛ يُعلَّم ==واحد كأساسي== — الحساب الذي يصل السحب إليه افتراضيًا.",
          },
        },
      ],
    },
  ],
};

export default page;
