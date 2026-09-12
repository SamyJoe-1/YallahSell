import type { DocPage } from "../../types";

const W = 1785;
const H = 1254;

const page: DocPage = {
  slug: "orders/create",
  title: { en: "Creating orders", ar: "إنشاء الطلبات" },
  summary: {
    en: "One by hand, or a spreadsheet full at once. Either way, the order starts empty.",
    ar: "طلب واحد يدويًا، أو جدول بيانات كامل دفعة واحدة. في الحالتين، يبدأ الطلب فارغًا.",
  },
  source: [
    "frontend/src/app/(dash)/orders/create/page.tsx",
    "frontend/src/components/orders/import/OrderImportWizard.tsx",
  ],
  blocks: [
    {
      kind: "note",
      tone: "info",
      text: {
        en: "An order is born with ==no products and no stock moved==. You give it a destination and a client; the team adds the products during the confirmation call.",
        ar: "يُنشأ الطلب بلا ==منتجات وبدون تحريك مخزون==. أنت تعطيه وجهة وعميلًا؛ والفريق يضيف المنتجات أثناء مكالمة التأكيد.",
      },
    },

    { kind: "h", level: 2, id: "manual", text: { en: "One order", ar: "طلب واحد" } },
    {
      kind: "split",
      shot: {
        src: "orders/create.png",
        width: W,
        height: H,
        alt: { en: "The order creation form: destination fields and client fields.", ar: "نموذج إنشاء طلب: حقول الوجهة وحقول العميل." },
      },
      body: [
        {
          kind: "fields",
          rows: [
            {
              name: { en: "Destination", ar: "الوجهة" },
              desc: { en: "Country, city, area — where the parcel goes.", ar: "الدولة والمدينة والمنطقة — إلى أين يذهب الطرد." },
            },
            {
              name: { en: "Client", ar: "العميل" },
              desc: { en: "Name, phone, address — who receives it.", ar: "الاسم والهاتف والعنوان — من يستلمه." },
            },
          ],
        },
      ],
    },

    { kind: "h", level: 2, id: "import", text: { en: "In bulk", ar: "بالجملة" } },
    {
      kind: "split",
      side: "end",
      shot: {
        src: "orders/import.png",
        width: W,
        height: H,
        alt: { en: "The bulk order import wizard, mapping spreadsheet columns to order fields.", ar: "معالج استيراد الطلبات بالجملة، يربط أعمدة جدول البيانات بحقول الطلب." },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "Four steps: pick the order type, pick the market, upload a spreadsheet and map its columns, then confirm a summary before anything is created.",
            ar: "أربع خطوات: اختر نوع الطلب، اختر السوق، ارفع جدول بيانات واربط أعمدته، ثم أكّد ملخصًا قبل إنشاء أي شيء.",
          },
        },
      ],
    },
  ],
};

export default page;
