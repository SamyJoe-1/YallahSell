import type { DocPage } from "../../types";

/**
 * Shared image geometry.
 *
 * The captures are CROPPED to the dashboard's content region (see
 * scripts/capture.mjs), not to the window, so this is the cropped size and not
 * the viewport. `node scripts/shot-sizes.mjs` prints the real numbers for
 * every screenshot; they are declared here because `next/image` needs both to
 * reserve the box, and a guessed pair makes the article jump as images decode.
 */
const W = 1785;
const H = 1254;

const page: DocPage = {
  slug: "products/add",
  title: {
    en: "Adding a product",
    ar: "إضافة منتج",
  },
  summary: {
    en: "Four steps, then review. Nothing you submit goes live on its own.",
    ar: "أربع خطوات، ثم مراجعة. لا شيء ترسله يُنشر تلقائيًا.",
  },
  source: [
    "frontend/src/components/product/ProductForm.tsx (MERCHANT_STEPS)",
    "frontend/src/components/product/StatusFlow.tsx (GATES)",
  ],
  blocks: [
    {
      kind: "note",
      tone: "info",
      title: { en: "Where to start", ar: "من أين تبدأ" },
      text: {
        en: "Open [My products](/en/products/list) → **Add product**. The header reads ==New — starts at moderator approval==: you're submitting, not publishing.",
        ar: "افتح [منتجاتي](/ar/products/list) ← **إضافة منتج**. الترويسة تقول ==جديد — يبدأ بموافقة المشرف==: أنت ترسل للمراجعة، لا تنشر.",
      },
    },

    /* ── Step 1 ─────────────────────────────────────────────────────────── */
    {
      kind: "h",
      level: 2,
      id: "step-1",
      text: { en: "Step 1 — Basic Info", ar: "الخطوة ١ — المعلومات الأساسية" },
    },
    {
      kind: "split",
      shot: {
        src: "products/wizard-1-basic.png",
        width: W,
        height: H,
        alt: {
          en: "The Add product form on step one, showing the Title field with AR and RU tabs, a rich text Description editor, and a Category search box.",
          ar: "نموذج إضافة منتج في الخطوة الأولى، ويظهر حقل العنوان مع تبويبي AR وRU، ومحرر وصف بنص منسق، وحقل بحث التصنيف.",
        },
        caption: {
          en: "Three fields. Two required.",
          ar: "ثلاثة حقول، اثنان مطلوبان.",
        },
      },
      body: [
        {
          kind: "fields",
          rows: [
            {
              name: { en: "Title", ar: "العنوان" },
              required: true,
              type: { en: "Up to 255 characters", ar: "حتى ٢٥٥ حرفًا" },
              desc: {
                en: "One tab per language. ==English and Arabic are required==; Russian isn't. !!Leave Russian empty and it's saved as a copy of the English title!!, not rejected.",
                ar: "تبويب لكل لغة. ==الإنجليزية والعربية مطلوبتان==؛ الروسية ليست كذلك. !!اتركها فارغة فتُحفظ كنسخة من العنوان الإنجليزي!!، لا تُرفض.",
              },
            },
            {
              name: { en: "Description", ar: "الوصف" },
              type: { en: "Formatted text", ar: "نص منسق" },
              desc: {
                en: "A small rich-text editor, its own AR/RU tabs. Becomes the product page body on the marketplace.",
                ar: "محرر نصوص منسقة صغير، بتبويبات AR/RU خاصة به. يصبح متن صفحة المنتج في السوق.",
              },
            },
            {
              name: { en: "Category", ar: "التصنيف" },
              required: true,
              type: { en: "Search and pick one", ar: "ابحث واختر واحدًا" },
              desc: {
                en: "==One category only==. Decides where the product shows up when a buyer browses by section.",
                ar: "==تصنيف واحد فقط==. يحدد أين يظهر المنتج حين يتصفح المشتري السوق حسب القسم.",
              },
            },
          ],
        },
      ],
    },

    /* ── Step 2 ─────────────────────────────────────────────────────────── */
    {
      kind: "h",
      level: 2,
      id: "step-2",
      text: { en: "Step 2 — Thumbnail & Media", ar: "الخطوة ٢ — الصورة والوسائط" },
    },
    {
      kind: "split",
      side: "end",
      shot: {
        src: "products/wizard-2-media.png",
        width: W,
        height: H,
        alt: {
          en: "Step two of the Add product form, showing a required Thumbnail dropzone beside a Gallery dropzone that accepts several files.",
          ar: "الخطوة الثانية من نموذج إضافة منتج، وتظهر منطقة إفلات مطلوبة للصورة المصغّرة بجانب منطقة معرض الصور التي تقبل عدة ملفات.",
        },
        caption: {
          en: "Two dropzones — drag-and-drop or click to browse.",
          ar: "منطقتا إفلات — سحب وإفلات أو نقر للاختيار.",
        },
      },
      body: [
        {
          kind: "fields",
          rows: [
            {
              name: { en: "Thumbnail", ar: "الصورة المصغّرة" },
              required: true,
              type: { en: "One image", ar: "صورة واحدة" },
              desc: {
                en: "Represents the product everywhere it's listed. ==The one image a buyer decides on== before they click.",
                ar: "تمثل المنتج في كل مكان يُعرض فيه. ==الصورة التي يقرر عليها المشتري== قبل أن ينقر.",
              },
            },
            {
              name: { en: "Gallery", ar: "معرض الصور" },
              type: { en: "Several images", ar: "عدة صور" },
              desc: {
                en: "Other angles, in use, size reference, box contents. Shown on the product page after the thumbnail.",
                ar: "زوايا أخرى، أثناء الاستخدام، مرجع للحجم، محتويات العلبة. تظهر في صفحة المنتج بعد الصورة المصغّرة.",
              },
            },
          ],
        },
        {
          kind: "note",
          tone: "warn",
          text: {
            en: "A missing thumbnail blocks submission at step 4, !!not here!! — every problem is reported at once, with a link to its step.",
            ar: "غياب الصورة المصغّرة يمنع الإرسال في الخطوة ٤، !!لا هنا!! — تُعرض كل المشاكل دفعة واحدة مع رابط لخطوتها.",
          },
        },
      ],
    },

    /* ── Step 3 ─────────────────────────────────────────────────────────── */
    {
      kind: "h",
      level: 2,
      id: "step-3",
      text: { en: "Step 3 — Markets", ar: "الخطوة ٣ — الأسواق" },
    },
    {
      kind: "split",
      shot: {
        src: "products/wizard-3-markets.png",
        width: W,
        height: H,
        alt: {
          en: "Step three of the Add product form, showing one market row with a Choose a country selector.",
          ar: "الخطوة الثالثة من نموذج إضافة منتج، ويظهر صف سوق واحد مع محدد اختر دولة.",
        },
        caption: {
          en: "One row per country. Price and stock appear once a country is chosen.",
          ar: "صف واحد لكل دولة. يظهر السعر والمخزون بعد اختيار الدولة.",
        },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "A country is a ==separate SKU with its own price== — the same item lands at a different cost, and in a different currency, in each market.",
            ar: "الدولة ==صنف منفصل بسعره الخاص== — نفس القطعة تكلف مبلغًا مختلفًا وتُدفع بعملة مختلفة في كل سوق.",
          },
        },
        {
          kind: "fields",
          rows: [
            {
              name: { en: "Country", ar: "الدولة" },
              required: true,
              desc: {
                en: "Pick from the platform's countries. ==A country you don't add is a country the product can't sell in==.",
                ar: "اختر من دول المنصة. ==الدولة التي لا تضيفها هي دولة لا يمكن بيع المنتج فيها==.",
              },
            },
            {
              name: { en: "Price", ar: "السعر" },
              required: true,
              desc: {
                en: "In that country's currency. Your asking price — up-sell, cross-sell and margin rules can still move the final order price.",
                ar: "بعملة تلك الدولة. سعرك المطلوب — قواعد البيع الإضافي والمتقاطع والهوامش قد تغيّر السعر النهائي في الطلب.",
              },
            },
            {
              name: { en: "Stock", ar: "المخزون" },
              desc: {
                en: "++Leave it at zero and the product still gets reviewed++ — stock is managed later, from the product's Stock page.",
                ar: "++اتركه صفرًا ويمكن مع ذلك مراجعة المنتج++ — المخزون يُدار لاحقًا من صفحة المخزون للمنتج.",
              },
            },
          ],
        },
        {
          kind: "note",
          tone: "info",
          text: {
            en: "Add more countries by adding more rows. No limit — but each one is a price and stock you now own.",
            ar: "أضف دولًا أخرى بإضافة صفوف أخرى. لا حد — لكن كل دولة سعر ومخزون تصبح مسؤولًا عنهما.",
          },
        },
      ],
    },

    /* ── Step 4 ─────────────────────────────────────────────────────────── */
    {
      kind: "h",
      level: 2,
      id: "step-4",
      text: { en: "Step 4 — Review & Submit", ar: "الخطوة ٤ — المراجعة والإرسال" },
    },
    {
      kind: "split",
      side: "end",
      shot: {
        src: "products/wizard-4-review.png",
        width: W,
        height: H,
        alt: {
          en: "The final step of the Add product form, showing a read-only recap of everything entered and the submit control.",
          ar: "الخطوة الأخيرة من نموذج إضافة منتج، وتعرض ملخصًا للقراءة فقط لكل ما أُدخل مع زر الإرسال.",
        },
        caption: {
          en: "Read-only recap. Step back to change anything.",
          ar: "ملخص للقراءة فقط. عُد خطوة لتغيير أي شيء.",
        },
      },
      body: [
        {
          kind: "p",
          text: {
            en: "==Validation runs on the whole form here==, not step by step, so an earlier mistake surfaces now — each error links to its step and field.",
            ar: "==يتم التحقق من النموذج كله هنا==، لا خطوة بخطوة، فيظهر خطأ سابق الآن — كل خطأ رابط إلى خطوته وحقله.",
          },
        },
        {
          kind: "note",
          tone: "success",
          title: { en: "Your draft is kept", ar: "مسودتك محفوظة" },
          text: {
            en: "Saved as you go, including which step you were on. **Discard draft**, top of the form, throws it away.",
            ar: "تُحفظ أثناء عملك، بما في ذلك الخطوة التي كنت فيها. **تجاهل المسودة**، أعلى النموذج، يمسحها.",
          },
        },
      ],
    },

    /* ── After submit ───────────────────────────────────────────────────── */
    {
      kind: "h",
      level: 2,
      id: "after",
      text: { en: "What happens after you submit", ar: "ماذا يحدث بعد الإرسال" },
    },
    {
      kind: "p",
      text: {
        en: "Three gates. ~~Not on the marketplace~~ until the last one clears — any gate can reject instead of passing it on.",
        ar: "ثلاث بوابات. ~~ليس على السوق~~ حتى تُجتاز الأخيرة — أي بوابة قد ترفضه بدل تمريره.",
      },
    },
    {
      kind: "flow",
      items: [
        {
          label: { en: "Moderator", ar: "المشرف" },
          desc: {
            en: "Content check — titles, media, category.",
            ar: "فحص المحتوى — العناوين والوسائط والتصنيف.",
          },
        },
        {
          label: { en: "Call Center", ar: "مركز الاتصال" },
          desc: {
            en: "Sellability check — can the floor sell it.",
            ar: "فحص القابلية للبيع — هل يستطيع الفريق بيعه.",
          },
        },
        {
          label: { en: "Admin", ar: "الإدارة" },
          desc: {
            en: "Final sign-off before the marketplace.",
            ar: "الاعتماد النهائي قبل السوق.",
          },
        },
        {
          label: { en: "Live", ar: "منشور" },
          desc: {
            en: "Public on the marketplace.",
            ar: "متاح للعموم على السوق.",
          },
        },
      ],
    },
    {
      kind: "p",
      text: {
        en: "Track it from [My products](/en/products/list): the ==Status== column reads **Pending** until the last gate clears, then **Live** or **Hidden**.",
        ar: "تابعه من [منتجاتي](/ar/products/list): يعرض عمود ==الحالة== **قيد الانتظار** حتى تُجتاز البوابة الأخيرة، ثم **منشور** أو **مخفي**.",
      },
    },
  ],
};

export default page;
