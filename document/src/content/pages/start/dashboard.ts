import type { DocPage } from "../../types";

const W = 2160;
const H = 1350;

const page: DocPage = {
  slug: "start/dashboard",
  title: { en: "Your dashboard", ar: "لوحة التحكم" },
  summary: {
    en: "The shell around every page — sidebar, top bar, bell — and the home screen behind them.",
    ar: "الإطار حول كل صفحة — الشريط الجانبي والشريط العلوي والجرس — والشاشة الرئيسية خلفها.",
  },
  source: [
    "frontend/src/components/shell/DashboardShell.tsx",
    "frontend/src/app/dashboard/get-started/page.tsx",
  ],
  blocks: [
    { kind: "h", level: 2, id: "shell", text: { en: "The shell", ar: "الإطار" } },
    {
      kind: "fields",
      rows: [
        {
          name: { en: "Sidebar", ar: "الشريط الجانبي" },
          desc: {
            en: "Every section you can reach. Collapses to icons only; a red count on a section means something new landed there.",
            ar: "كل قسم يمكنك الوصول إليه. يُطوى إلى أيقونات فقط؛ رقم أحمر على قسم يعني وصول شيء جديد إليه.",
          },
        },
        {
          name: { en: "Top bar", ar: "الشريط العلوي" },
          desc: {
            en: "Search, the notification bell, and your account menu — theme and language live here too.",
            ar: "البحث وجرس الإشعارات وقائمة حسابك — المظهر واللغة موجودان هنا أيضًا.",
          },
        },
      ],
    },

    { kind: "h", level: 2, id: "get-started", text: { en: "Get Started — your home screen", ar: "ابدأ الآن — شاشتك الرئيسية" } },
    {
      kind: "split",
      shot: {
        src: "start/get-started.png",
        width: W,
        height: H,
        alt: {
          en: "The Get Started home screen: a greeting, a banner, a market picker, and service cards.",
          ar: "شاشة ابدأ الآن الرئيسية: ترحيب وبانر ومحدد سوق وبطاقات خدمات.",
        },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "The first thing you see after signing in. ==Pick a market== and the services available there appear below it — nothing else on this page needs that choice.",
            ar: "أول ما تراه بعد تسجيل الدخول. ==اختر سوقًا== فتظهر الخدمات المتاحة فيه أسفله — لا شيء آخر في هذه الصفحة يحتاج هذا الاختيار.",
          },
        },
      ],
    },
  ],
};

export default page;
