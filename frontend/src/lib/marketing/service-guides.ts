import type { Locale } from "@/lib/i18n";
import type { ServiceSlug } from "@/lib/marketing/content";

/**
 * Long-form copy for the service detail pages.
 *
 * SERVER-SIDE ONLY, and deliberately NOT part of `content/marketing/*.json`:
 * that object is serialized into every public page and bundled into the
 * dashboard, and this text is read by exactly one route.
 *
 * Every claim here restates the Terms, the Return Policy or the docs site. Keep
 * it that way: no success rates, delivery times or prices that are not
 * published there.
 */
export interface GuideSection {
  title: string;
  body?: string[];
  steps?: { title: string; body: string }[];
  items?: string[];
  table?: { head: string[]; rows: string[][] };
  faq?: { q: string; a: string }[];
}

export interface ServiceGuide {
  /** `<title>` for the page, replacing the generic "name — headline". */
  metaTitle: string;
  sections: GuideSection[];
}

export const SERVICE_GUIDES: Partial<Record<ServiceSlug, Record<Locale, ServiceGuide>>> = {
  dropshipping: {
    en: {
      metaTitle: "Dropshipping in Saudi Arabia & the Gulf with Cash on Delivery | YallahSell",
      sections: [
        {
          title: "What is cash-on-delivery dropshipping?",
          body: [
            "Cash-on-delivery (COD) dropshipping means you sell a product you do not stock, and the customer pays the courier when the parcel arrives. With YallahSell, you market the product and set the selling price. We store it, call the customer to confirm the order, ship it, collect the cash and add your share to your wallet.",
            "An order only becomes money once it is delivered. That is why the confirmation call and the delivery matter as much as the ad that brought the customer in.",
          ],
        },
        {
          title: "How a dropshipping order works, step by step",
          steps: [
            { title: "Pick a product", body: "Browse the catalog by country and category. Each product shows its price, stock and delivery time for each market." },
            { title: "Set your price and sell", body: "Choose your selling price and promote the product through your store, a landing page, ads or social media." },
            { title: "Send us the order", body: "Orders arrive automatically from a connected store, or you add them yourself in the dashboard." },
            { title: "We confirm it by phone", body: "Our call center contacts the customer to confirm the order before it ships." },
            { title: "We pack and deliver", body: "The order is prepared in our warehouse and handed to a courier. The customer pays at the door." },
            { title: "You get paid", body: "After settlement, your share is added to your wallet, and you request a withdrawal to your bank account." },
          ],
        },
        {
          title: "Who does what",
          table: {
            head: ["Task", "You", "YallahSell"],
            rows: [
              ["Choosing products and the selling price", "Yes", "—"],
              ["Marketing and advertising costs", "Yes", "—"],
              ["Sourcing and storing stock", "—", "Yes"],
              ["Order confirmation calls", "—", "Yes"],
              ["Packing and delivery", "—", "Yes"],
              ["Collecting cash on delivery", "—", "Yes"],
            ],
          },
        },
        {
          title: "How your profit is calculated",
          body: [
            "Your profit is the customer's price minus the product cost, delivery fees, service fees and any return charges. There is no stock to buy up front and no minimum order.",
            "Returns are a normal part of cash on delivery. When a customer refuses or cannot receive an order, return charges may be deducted from your wallet, so leave room for them when you set your price. Your advertising costs are also yours to cover.",
          ],
        },
        {
          title: "Ways to send us your orders",
          items: [
            "Shopify: orders arrive automatically from your store.",
            "EasyOrder: orders arrive automatically from your storefront.",
            "Google Sheets: we read new orders from a sheet you keep updated.",
            "Webhook: connect your own website or any tool that can send one.",
            "By hand: add orders in the dashboard, with no store needed.",
          ],
        },
        {
          title: "Is it a good fit for you?",
          body: [
            "It suits marketers and online sellers who want to sell in Saudi Arabia, the UAE, Kuwait, Qatar, Bahrain or Oman without buying stock or building a warehouse and call center.",
            "It is not guaranteed income. Results depend on your product choice, your ads and how many customers accept their orders. If you already own your products, YallahShip stores and ships them for you. If you only need confirmation calls, look at YallahCare.",
          ],
        },
        {
          title: "Dropshipping questions",
          faq: [
            { q: "Do I need a Shopify store to start?", a: "No. You can connect a Shopify store, but you can also use Google Sheets, a webhook, or add orders by hand in the dashboard." },
            { q: "Do I have to buy stock first?", a: "No. You sell products that are already in stock with us, and there is no minimum order." },
            { q: "Can I choose my own selling price?", a: "Yes, unless a specific product has its own pricing rule. The recommended price is only a guide." },
            { q: "Can I sell a product that is not in the catalog?", a: "Yes. You can ask our sourcing service to bring in a specific product." },
          ],
        },
      ],
    },
    ar: {
      metaTitle: "دروبشيبينغ في السعودية والخليج مع الدفع عند الاستلام | يلا سيل",
      sections: [
        {
          title: "ما هو الدروبشيبينغ مع الدفع عند الاستلام؟",
          body: [
            "الدروبشيبينغ مع الدفع عند الاستلام يعني أن تبيع منتجاً لا تخزّنه، ويدفع العميل للمندوب عند وصول الطلب. مع يلا سيل، أنت تسوّق المنتج وتحدد سعر البيع، ونحن نخزّنه ونتصل بالعميل لتأكيد الطلب ونشحنه ونحصّل المبلغ ونضيف حصتك إلى محفظتك.",
            "الطلب لا يصبح مالاً إلا بعد تسليمه. لذلك فإن مكالمة التأكيد والتوصيل لا يقلان أهمية عن الإعلان الذي جلب العميل.",
          ],
        },
        {
          title: "كيف يسير طلب الدروبشيبينغ خطوة بخطوة",
          steps: [
            { title: "اختر منتجاً", body: "تصفّح الكتالوج حسب الدولة والفئة. يعرض كل منتج سعره ومخزونه ومدة توصيله في كل سوق." },
            { title: "حدد سعرك وابدأ البيع", body: "اختر سعر البيع وروّج للمنتج عبر متجرك أو صفحة هبوط أو الإعلانات أو منصات التواصل." },
            { title: "أرسل لنا الطلب", body: "تصل الطلبات تلقائياً من متجرك المربوط، أو تضيفها بنفسك من لوحة التحكم." },
            { title: "نؤكده هاتفياً", body: "يتواصل مركز الاتصال لدينا مع العميل لتأكيد الطلب قبل شحنه." },
            { title: "نجهّزه ونوصله", body: "يُجهَّز الطلب في مستودعنا ويُسلَّم للمندوب، ويدفع العميل عند الباب." },
            { title: "تستلم أرباحك", body: "بعد التسوية تُضاف حصتك إلى محفظتك، وتطلب سحبها إلى حسابك البنكي." },
          ],
        },
        {
          title: "من يقوم بماذا",
          table: {
            head: ["المهمة", "أنت", "يلا سيل"],
            rows: [
              ["اختيار المنتجات وسعر البيع", "نعم", "—"],
              ["التسويق وتكاليف الإعلانات", "نعم", "—"],
              ["توفير المخزون وتخزينه", "—", "نعم"],
              ["مكالمات تأكيد الطلبات", "—", "نعم"],
              ["التغليف والتوصيل", "—", "نعم"],
              ["تحصيل الدفع عند الاستلام", "—", "نعم"],
            ],
          },
        },
        {
          title: "كيف يُحسب ربحك",
          body: [
            "ربحك هو السعر الذي يدفعه العميل ناقص تكلفة المنتج ورسوم التوصيل ورسوم الخدمة وأي رسوم إرجاع. لا تشتري مخزوناً مقدماً ولا يوجد حد أدنى للطلب.",
            "المرتجعات جزء طبيعي من الدفع عند الاستلام. إذا رفض العميل الطلب أو تعذّر تسليمه، فقد تُخصم رسوم الإرجاع من محفظتك، فاحسب لها هامشاً عند تحديد سعرك. وتكاليف إعلاناتك تقع عليك أيضاً.",
          ],
        },
        {
          title: "طرق إرسال طلباتك إلينا",
          items: [
            "Shopify: تصل الطلبات تلقائياً من متجرك.",
            "EasyOrder: تصل الطلبات تلقائياً من متجرك.",
            "Google Sheets: نقرأ الطلبات الجديدة من جدول تحدّثه أنت.",
            "Webhook: اربط موقعك الخاص أو أي أداة تدعم الإرسال.",
            "يدوياً: أضف الطلبات من لوحة التحكم دون الحاجة إلى متجر.",
          ],
        },
        {
          title: "هل تناسبك هذه الخدمة؟",
          body: [
            "تناسب المسوّقين والبائعين الذين يريدون البيع في السعودية أو الإمارات أو الكويت أو قطر أو البحرين أو عُمان دون شراء مخزون أو تأسيس مستودع ومركز اتصال.",
            "وهي ليست دخلاً مضموناً، فالنتائج تعتمد على اختيارك للمنتج وإعلاناتك وعدد العملاء الذين يستلمون طلباتهم. إذا كانت لديك منتجاتك الخاصة، فإن YallahShip تخزّنها وتشحنها لك. وإذا كنت تحتاج إلى مكالمات التأكيد فقط، فاطّلع على YallahCare.",
          ],
        },
        {
          title: "أسئلة عن الدروبشيبينغ",
          faq: [
            { q: "هل أحتاج إلى متجر Shopify لأبدأ؟", a: "لا. يمكنك ربط متجر Shopify، ويمكنك أيضاً استخدام Google Sheets أو Webhook أو إضافة الطلبات يدوياً من لوحة التحكم." },
            { q: "هل يجب أن أشتري المخزون أولاً؟", a: "لا. أنت تبيع منتجات متوفرة في مخزوننا، ولا يوجد حد أدنى للطلب." },
            { q: "هل يمكنني تحديد سعر البيع بنفسي؟", a: "نعم، ما لم يكن للمنتج قاعدة تسعير خاصة. السعر المقترح للاسترشاد فقط." },
            { q: "هل يمكنني بيع منتج غير موجود في الكتالوج؟", a: "نعم. يمكنك أن تطلب من خدمة التوريد لدينا إحضار منتج معين." },
          ],
        },
      ],
    },
  },
};
