import type { DocPage } from "../../types";

const W = 2160;
const H = 1350;

const page: DocPage = {
  slug: "start/services",
  title: { en: "The three services", ar: "الخدمات الثلاث" },
  summary: {
    en: "Dropshipping, YallahShip and YallahCare, each with its own page reached from Get Started.",
    ar: "الدروب شيبنج ويلا شيب ويلا كير، ولكل منها صفحتها الخاصة من ابدأ الآن.",
  },
  source: ["frontend/src/components/dashboard/service/ServiceView.tsx"],
  blocks: [
    {
      kind: "p",
      text: {
        en: "One account can run all three. Each service page states what it does and ends in a WhatsApp button to talk pricing and volume with the team — not a form.",
        ar: "يمكن لحساب واحد تشغيل الخدمات الثلاث. كل صفحة خدمة تشرح ما تفعله وتنتهي بزر واتساب للتحدث عن السعر والحجم مع الفريق — لا نموذج.",
      },
    },

    { kind: "h", level: 2, id: "drop", text: { en: "Dropshipping", ar: "الدروب شيبنج" } },
    {
      kind: "split",
      shot: {
        src: "start/dropshipping.png",
        width: W,
        height: H,
        alt: { en: "The Dropshipping service page.", ar: "صفحة خدمة الدروب شيبنج." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Sell what the platform already stocks. No buying, holding or shipping — your margin is buyer price minus supply price and fees.",
            ar: "تبيع ما تخزنه المنصة أصلًا. لا شراء ولا تخزين ولا شحن — ربحك هو سعر المشتري ناقص سعر التوريد والرسوم.",
          },
        },
      ],
    },

    { kind: "h", level: 2, id: "ship", text: { en: "YallahShip", ar: "يلا شيب" } },
    {
      kind: "split",
      side: "end",
      shot: {
        src: "start/yallahship.png",
        width: W,
        height: H,
        alt: { en: "The YallahShip service page.", ar: "صفحة خدمة يلا شيب." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Your own goods, our warehouse and couriers. You send stock in; the platform stores, picks, ships and collects.",
            ar: "بضاعتك الخاصة، ومستودعنا ومندوبونا. ترسل المخزون، وتتولى المنصة التخزين والتجهيز والشحن والتحصيل.",
          },
        },
      ],
    },

    { kind: "h", level: 2, id: "care", text: { en: "YallahCare", ar: "يلا كير" } },
    {
      kind: "split",
      shot: {
        src: "start/yallahcare.png",
        width: W,
        height: H,
        alt: { en: "The YallahCare service page.", ar: "صفحة خدمة يلا كير." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Just the call centre — confirmation calls and follow-ups on orders you already have.",
            ar: "مركز الاتصال فقط — مكالمات التأكيد والمتابعة للطلبات الموجودة لديك.",
          },
        },
      ],
    },
  ],
};

export default page;
