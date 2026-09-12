import type { DocPage } from "../../types";

const W = 1785;
const H = 1254;

const page: DocPage = {
  slug: "account/profile",
  title: { en: "Your account", ar: "حسابك" },
  summary: {
    en: "Your profile, and the notification bell in the top bar.",
    ar: "ملفك الشخصي، وجرس الإشعارات في الشريط العلوي.",
  },
  source: [
    "frontend/src/components/profile/ProfilePage.tsx",
    "frontend/src/components/shell/NotificationsPanel.tsx",
  ],
  blocks: [
    {
      kind: "split",
      shot: {
        src: "account/profile.png",
        width: W,
        height: H,
        alt: { en: "The account page, with a preview tab and an information tab.", ar: "صفحة الحساب، مع تبويب معاينة وتبويب معلومات." },
      },
      body: [
        {
          kind: "fields",
          rows: [
            { name: { en: "Preview", ar: "معاينة" }, desc: { en: "Your public-facing card — avatar, cover, bio.", ar: "بطاقتك المرئية للعموم — الصورة الشخصية والغلاف والنبذة." } },
            {
              name: { en: "Information", ar: "المعلومات" },
              desc: {
                en: "Everything editable except your ==handle and email== — those move only through support.",
                ar: "كل شيء قابل للتعديل إلا ==اسم المستخدم والبريد الإلكتروني== — لا يُغيَّران إلا عبر الدعم.",
              },
            },
          ],
        },
      ],
    },
    {
      kind: "h",
      level: 2,
      id: "notifications",
      text: { en: "Notifications", ar: "الإشعارات" },
    },
    {
      kind: "p",
      text: {
        en: "The bell in the top bar. Filter by type, mark things read, and use its gear to turn a type off.",
        ar: "الجرس في الشريط العلوي. صفّي حسب النوع، وضع علامة مقروء، واستخدم الترس لإيقاف نوع معين.",
      },
    },
  ],
};

export default page;
