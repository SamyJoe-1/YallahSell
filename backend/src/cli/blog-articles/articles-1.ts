import type { Article } from './article';

/** COD operations + pricing. Example numbers are labelled as examples in the text. */
export const ARTICLES_1: Article[] = [
  {
    slug: 'how-to-raise-your-cod-delivery-rate-to-75',
    en: {
      title: 'How to raise your COD delivery rate: a practical guide',
      excerpt:
        'Where cash-on-delivery orders are lost, how to measure each stage, and what to fix first to get more parcels accepted and paid for.',
      body: `
Your cash-on-delivery (COD) delivery rate is the share of shipped orders that customers accept and pay for. To raise it, confirm orders quickly, collect a complete address, state the full price before shipping, and follow up on failed deliveries while the customer still wants the product.

## Measure the right number first
Sellers often mix up two different rates. Use both, because they point to different problems.

| Rate | How to calculate it | What a low number tells you |
| Confirmation rate | Confirmed orders ÷ all orders | Weak leads, slow calls or wrong phone numbers |
| Delivery rate | Delivered orders ÷ shipped orders | Problems with the address, timing, price or trust |
| Overall rate | Delivered orders ÷ all orders | How much of your ad spend turns into cash |

Here is an example. You receive 100 orders, confirm 70 and deliver 50. Your confirmation rate is 70%, your delivery rate is about 71%, and your overall rate is 50%. If you only look at the delivery rate, you miss the 30 orders lost before shipping.

## Find out where orders are lost
Take your last 50 undelivered orders and write one reason next to each. Most fall into a few groups:

- The customer did not answer the phone.
- The address was incomplete or wrong.
- The customer said the price was different from the ad.
- The customer changed their mind or bought elsewhere.
- The customer was not home or did not have cash ready.
- The customer says they never placed the order.

Start with the biggest group. Guessing usually leads to fixing the wrong thing.

## Six fixes, in the order to try them
1. **Call sooner.** People remember what they ordered and why for a short time. Call new orders the same day, during hours when your customers normally answer.
2. **Try again at a different time.** One missed call is not a refusal. Change the hour, and send a short WhatsApp message saying who you are.
3. **Complete the address.** Ask for the city, district, street and a nearby landmark, then repeat it back.
4. **Say the total price.** State the product price and delivery together, as the one amount the customer will pay the courier.
5. **Agree on a delivery day.** Ask when someone will be available to receive the parcel and pay.
6. **Act on failed attempts quickly.** Contact the customer the same day, find out what happened and book a new attempt.

> If you can only do one thing this week, fix the price and address part of the confirmation call. It costs nothing and prevents two common reasons for refusal.

## Fix the promise, not only the call
A call cannot rescue a misleading ad. If the product looks bigger, better or cheaper in the ad than it does at the door, customers will refuse it. Compare your ad, your landing page and the real product side by side. The photos, size, color, quantity and price should all match.

## Watch the quality of your orders
A campaign can bring cheap orders that nobody accepts. Track the delivery rate for each product, ad and city. A more expensive order that gets delivered is worth more than two cheap ones that come back.

## What to review every week
- Confirmation rate and delivery rate for each product
- The top three reasons for refusal
- Cities with unusually low delivery
- Orders still waiting for a call or a second attempt

Change one thing at a time and give it enough orders before you judge it. For the call itself, use our [confirmation call script](post:script).
If you would rather hand over the calls, packing and delivery, see [how YallahSell dropshipping works](https://yallahsell.com/services/dropshipping).

?? What is a good COD delivery rate?
:: It depends on the country, product, price and quality of your traffic, so there is no single target for everyone. Compare each product with your own previous weeks and with the rate you need to break even.

?? Should I ship orders the customer did not confirm?
:: Usually not. An unconfirmed order is more likely to come back, and you may pay for the return. Keep trying to reach the customer first.

?? Does YallahSell confirm orders for me?
:: Yes. Our call center contacts customers to confirm orders before shipping. Your part is to send accurate customer details and advertise the product honestly.
`,
    },
    ar: {
      title: 'كيف ترفع نسبة التوصيل في الدفع عند الاستلام: دليل عملي',
      excerpt:
        'أين تضيع طلبات الدفع عند الاستلام، وكيف تقيس كل مرحلة، وما الذي تصلحه أولاً ليستلم عدد أكبر من العملاء طلباتهم.',
      body: `
نسبة التوصيل في الدفع عند الاستلام هي نسبة الطلبات المشحونة التي يستلمها العملاء ويدفعون ثمنها. ولرفعها: أكّد الطلبات بسرعة، وخذ عنواناً كاملاً، واذكر السعر النهائي قبل الشحن، وتابع محاولات التوصيل الفاشلة قبل أن يفقد العميل رغبته في المنتج.

## قِس الرقم الصحيح أولاً
يخلط كثير من البائعين بين نسبتين مختلفتين. استخدمهما معاً لأن كل واحدة تكشف مشكلة مختلفة.

| النسبة | طريقة الحساب | ماذا يعني انخفاضها |
| نسبة التأكيد | الطلبات المؤكدة ÷ كل الطلبات | عملاء غير جادين أو اتصال متأخر أو أرقام خاطئة |
| نسبة التوصيل | الطلبات المسلّمة ÷ الطلبات المشحونة | مشكلة في العنوان أو الموعد أو السعر أو الثقة |
| النسبة الكلية | الطلبات المسلّمة ÷ كل الطلبات | كم يتحول من إنفاقك الإعلاني إلى نقد |

مثال: وصلك 100 طلب، أكّدت منها 70 وسلّمت 50. نسبة التأكيد 70%، ونسبة التوصيل نحو 71%، والنسبة الكلية 50%. إذا نظرت إلى نسبة التوصيل وحدها فلن ترى 30 طلباً ضاعت قبل الشحن.

## اعرف أين تضيع الطلبات
خذ آخر 50 طلباً لم تُسلَّم واكتب سبباً واحداً بجانب كل طلب. ستجد أن معظمها يقع في مجموعات قليلة:

- العميل لم يرد على الهاتف.
- العنوان ناقص أو خاطئ.
- العميل يقول إن السعر مختلف عن الإعلان.
- العميل غيّر رأيه أو اشترى من مكان آخر.
- العميل لم يكن في المنزل أو لم يكن معه نقد.
- العميل يقول إنه لم يطلب شيئاً.

ابدأ بالمجموعة الأكبر، فالتخمين يجعلك تصلح المشكلة الخطأ.

## ستة إصلاحات بالترتيب
1. **اتصل مبكراً.** يتذكر العميل ما طلبه ولماذا لفترة قصيرة. اتصل بالطلبات الجديدة في اليوم نفسه وفي ساعات يرد فيها عملاؤك عادة.
2. **أعد المحاولة في وقت آخر.** المكالمة الفائتة ليست رفضاً. غيّر الساعة وأرسل رسالة واتساب قصيرة تعرّف فيها بنفسك.
3. **أكمل العنوان.** اطلب المدينة والحي والشارع ومعلماً قريباً، ثم أعد قراءته على العميل.
4. **اذكر السعر النهائي.** قل سعر المنتج مع التوصيل كمبلغ واحد سيدفعه للمندوب.
5. **اتفق على يوم التوصيل.** اسأل متى يوجد من يستلم الطلب ويدفع.
6. **تحرّك بسرعة بعد المحاولة الفاشلة.** تواصل مع العميل في اليوم نفسه واعرف السبب وحدد موعداً جديداً.

> إذا كان بإمكانك فعل شيء واحد هذا الأسبوع، فأصلح الجزء الخاص بالسعر والعنوان في مكالمة التأكيد. لا يكلفك شيئاً ويمنع سببين شائعين للرفض.

## أصلح الوعد وليس المكالمة فقط
لا تستطيع المكالمة إنقاذ إعلان مضلل. إذا بدا المنتج في الإعلان أكبر أو أفضل أو أرخص مما يصل إلى الباب، فسيرفضه العميل. قارن الإعلان وصفحة الهبوط والمنتج الحقيقي جنباً إلى جنب، وتأكد من تطابق الصور والمقاس واللون والكمية والسعر.

## راقب جودة الطلبات
قد تجلب حملة إعلانية طلبات رخيصة لا يستلمها أحد. تابع نسبة التوصيل لكل منتج وإعلان ومدينة. الطلب الأغلى الذي يُسلَّم أفضل من طلبين رخيصين يعودان إليك.

## ما الذي تراجعه كل أسبوع
- نسبة التأكيد ونسبة التوصيل لكل منتج
- أهم ثلاثة أسباب للرفض
- المدن التي ينخفض فيها التوصيل بشكل غير معتاد
- الطلبات التي تنتظر اتصالاً أو محاولة ثانية

غيّر شيئاً واحداً في كل مرة وانتظر عدداً كافياً من الطلبات قبل الحكم. وللمكالمة نفسها استخدم [نص مكالمة التأكيد](post:script).
وإذا كنت تفضّل أن يتولى فريق آخر المكالمات والتجهيز والتوصيل، فاطّلع على [خدمة الدروبشيبينغ من يلا سيل](https://yallahsell.com/ar/services/dropshipping).

?? ما نسبة التوصيل الجيدة في الدفع عند الاستلام؟
:: تختلف حسب الدولة والمنتج والسعر وجودة الزيارات، فلا يوجد رقم واحد يناسب الجميع. قارن كل منتج بأسابيعه السابقة وبالنسبة التي تحتاجها لتغطية تكاليفك.

?? هل أشحن طلباً لم يؤكده العميل؟
:: في الغالب لا. الطلب غير المؤكد أقرب إلى الإرجاع وقد تتحمل تكلفته. واصل محاولة الوصول إلى العميل أولاً.

?? هل تؤكد يلا سيل الطلبات نيابة عني؟
:: نعم. يتواصل مركز الاتصال لدينا مع العملاء لتأكيد الطلبات قبل الشحن. ودورك أن ترسل بيانات صحيحة وأن تعلن عن المنتج بصدق.
`,
    },
  },
  {
    slug: 'pricing-dropshipping-products-for-the-saudi-market',
    en: {
      title: 'Pricing dropshipping products for the Saudi market',
      excerpt:
        'A simple break-even formula for cash-on-delivery products, with a worked example that includes ads, delivery fees and returns.',
      body: `
To price a cash-on-delivery product, add the product cost, delivery and service fees, the advertising cost of each delivered order and your share of return charges. That total is your break-even price. Your selling price has to be above it and still make sense to the customer.

## Why doubling the product cost does not work
A fixed markup ignores the largest costs in COD. You pay for ads on every order, including the ones that are never delivered. You may also pay for parcels that come back. Two products with the same cost can need very different prices if customers accept one more often than the other.

## The costs to include
- **Product cost:** what you pay for each unit sold.
- **Delivery and service fees:** check the current fees for the country before you launch.
- **Ad cost per order:** your ad spend divided by all orders received.
- **Return charges:** what a refused or undelivered parcel costs you.

If tax applies to your business, include it too. Ask an accountant, because the answer depends on your situation.

## The break-even formula
Break-even price = product cost + fees + (ad cost per order ÷ share of orders delivered) + (return charge × returned orders ÷ delivered orders)

The third part is the one most sellers forget. If you pay 25 SAR in ads for each order and half of your orders are delivered, each delivered order really costs you 50 SAR in ads.

## A worked example
These numbers are only an example. Replace them with your own.

| Item | Example value |
| Product cost | 45 SAR |
| Delivery and service fees | 30 SAR |
| Ad cost per order received | 25 SAR |
| Charge for each returned order | 20 SAR |
| Orders received | 100 |
| Orders delivered | 50 |
| Orders shipped but returned | 20 |

The break-even price is 45 + 30 + (25 ÷ 0.5) + (20 × 20 ÷ 50). That is 45 + 30 + 50 + 8 = **133 SAR**.

At a selling price of 149 SAR, you earn 16 SAR on each delivered order, or 800 SAR in total. Now see what happens when fewer of the 70 shipped orders are accepted:

| Delivered | Returned | Total profit at 149 SAR |
| 50 | 20 | 800 SAR |
| 45 | 25 | 330 SAR |
| 40 | 30 | 140 SAR loss |

The product, price and ads are the same. Ten fewer deliveries turn a profit into a loss, so calculate your price with a cautious delivery rate, not your best week.

## Check the price against the market
Your break-even price tells you the minimum. The customer decides the maximum. Search for the product on the stores your customers use and compare the full price including delivery. If your price is higher, there should be a clear reason, such as faster delivery, a bundle, better instructions or a guarantee you can honor.

## When the numbers do not work
1. Improve confirmation and delivery before cutting the price.
2. Offer two or three units together, so one delivery covers more value.
3. Test a new ad to lower the cost per order.
4. Drop the product if it only works with perfect results.

Avoid hiding the delivery fee to make the price look lower. The customer finds out on the call or at the door, and you lose the order after paying for it.

## Review the price after launch
Your first price is an estimate. After enough orders, replace every estimate with your real numbers and calculate again. Do it separately for each country, because fees and delivery results differ. Our guide to [raising your delivery rate](post:delivery) covers the number that changes the result most in this example.
Supply prices for each country are listed in the [YallahSell catalog](https://catalog.yallahsell.com), so you can start your calculation there.

?? Is a low price better for cash on delivery?
:: Not always. A low price can bring more orders, but it leaves less room for ads and returns. Test prices that are all above your break-even point.

?? Should delivery be free?
:: You can include delivery in the product price or show it separately. Either works if the customer sees the full amount before ordering.

?? Can I set my own price on YallahSell?
:: Yes, unless a specific product has its own pricing rule. The recommended selling price is a guide.
`,
    },
    ar: {
      title: 'تسعير منتجات الدروبشيبينغ للسوق السعودي',
      excerpt:
        'معادلة بسيطة لحساب سعر التعادل لمنتجات الدفع عند الاستلام، مع مثال محسوب يشمل الإعلانات والتوصيل والمرتجعات.',
      body: `
لتسعير منتج بالدفع عند الاستلام، اجمع تكلفة المنتج ورسوم التوصيل والخدمة وتكلفة الإعلان لكل طلب مُسلَّم ونصيبه من رسوم الإرجاع. الناتج هو سعر التعادل. يجب أن يكون سعر البيع أعلى منه وأن يبقى مقنعاً للعميل.

## لماذا لا يكفي ضرب التكلفة في اثنين
هامش الربح الثابت يتجاهل أكبر التكاليف في الدفع عند الاستلام. أنت تدفع ثمن الإعلان لكل طلب، حتى الطلبات التي لا تُسلَّم، وقد تدفع أيضاً عن الطرود التي تعود. لذلك قد يحتاج منتجان لهما التكلفة نفسها إلى سعرين مختلفين تماماً.

## التكاليف التي يجب حسابها
- **تكلفة المنتج:** ما تدفعه عن كل قطعة مباعة.
- **رسوم التوصيل والخدمة:** راجع الرسوم الحالية للدولة قبل الإطلاق.
- **تكلفة الإعلان لكل طلب:** إنفاقك الإعلاني مقسوماً على كل الطلبات الواردة.
- **رسوم الإرجاع:** ما يكلفك الطرد المرفوض أو الذي لم يُسلَّم.

وإذا كانت الضريبة تنطبق على نشاطك فأضفها أيضاً. اسأل محاسباً لأن الإجابة تعتمد على وضعك.

## معادلة سعر التعادل
سعر التعادل = تكلفة المنتج + الرسوم + (تكلفة الإعلان لكل طلب ÷ نسبة الطلبات المسلّمة) + (رسوم الإرجاع × الطلبات المرتجعة ÷ الطلبات المسلّمة)

الجزء الثالث هو ما ينساه معظم البائعين. إذا دفعت 25 ريالاً إعلانات لكل طلب وسُلّم نصف طلباتك، فإن كل طلب مُسلَّم يكلفك فعلياً 50 ريالاً من الإعلانات.

## مثال محسوب
هذه الأرقام للتوضيح فقط، فاستبدلها بأرقامك.

| البند | القيمة في المثال |
| تكلفة المنتج | 45 ريالاً |
| رسوم التوصيل والخدمة | 30 ريالاً |
| تكلفة الإعلان لكل طلب وارد | 25 ريالاً |
| رسوم كل طلب مرتجع | 20 ريالاً |
| الطلبات الواردة | 100 |
| الطلبات المسلّمة | 50 |
| الطلبات المشحونة ثم المرتجعة | 20 |

سعر التعادل = 45 + 30 + (25 ÷ 0.5) + (20 × 20 ÷ 50)، أي 45 + 30 + 50 + 8 = **133 ريالاً**.

إذا بعت بسعر 149 ريالاً فستربح 16 ريالاً من كل طلب مُسلَّم، أي 800 ريال في المجموع. انظر ماذا يحدث إذا استلم عدد أقل من أصل 70 طلباً مشحوناً:

| المسلّمة | المرتجعة | الربح الكلي بسعر 149 ريالاً |
| 50 | 20 | 800 ريال |
| 45 | 25 | 330 ريالاً |
| 40 | 30 | خسارة 140 ريالاً |

المنتج والسعر والإعلان لم تتغير، لكن نقص عشرة طلبات مسلّمة حوّل الربح إلى خسارة. لذلك احسب سعرك على نسبة توصيل متحفظة وليس على أفضل أسبوع لديك.

## قارن السعر بالسوق
سعر التعادل يخبرك بالحد الأدنى، والعميل يحدد الحد الأعلى. ابحث عن المنتج في المتاجر التي يستخدمها عملاؤك وقارن السعر الكامل مع التوصيل. إذا كان سعرك أعلى فيجب أن يكون هناك سبب واضح مثل توصيل أسرع أو عرض مجمّع أو شرح أفضل أو ضمان تستطيع الالتزام به.

## عندما لا تنجح الأرقام
1. حسّن التأكيد والتوصيل قبل خفض السعر.
2. اعرض قطعتين أو ثلاثاً معاً لتغطي عملية توصيل واحدة قيمة أكبر.
3. جرّب إعلاناً جديداً لخفض تكلفة الطلب.
4. اترك المنتج إذا كان لا ينجح إلا بنتائج مثالية.

لا تُخفِ رسوم التوصيل ليبدو السعر أقل. سيعرفها العميل في المكالمة أو عند الباب، وتخسر الطلب بعد أن دفعت تكلفته.

## راجع السعر بعد الإطلاق
سعرك الأول تقدير. بعد عدد كافٍ من الطلبات استبدل كل تقدير برقمك الحقيقي وأعد الحساب، وافعل ذلك لكل دولة على حدة لأن الرسوم ونتائج التوصيل تختلف. ويشرح دليل [رفع نسبة التوصيل](post:delivery) الرقم الأكثر تأثيراً في هذا المثال.
ستجد أسعار التوريد لكل دولة في [كتالوج يلا سيل](https://catalog.yallahsell.com)، ويمكنك أن تبدأ حسابك منه.

?? هل السعر المنخفض أفضل للدفع عند الاستلام؟
:: ليس دائماً. قد يجلب طلبات أكثر لكنه يترك مساحة أقل للإعلانات والمرتجعات. جرّب أسعاراً كلها أعلى من سعر التعادل.

?? هل أجعل التوصيل مجانياً؟
:: يمكنك إضافة التوصيل إلى سعر المنتج أو عرضه منفصلاً. كلاهما مناسب إذا رأى العميل المبلغ الكامل قبل الطلب.

?? هل يمكنني تحديد السعر بنفسي على يلا سيل؟
:: نعم، ما لم يكن للمنتج قاعدة تسعير خاصة. سعر البيع المقترح للاسترشاد.
`,
    },
  },
  {
    slug: 'writing-a-confirmation-call-script-that-customers-trust',
    en: {
      title: 'Writing a confirmation-call script that customers trust',
      excerpt:
        'A ready-to-use COD confirmation call script, with answers for common situations and a checklist for the notes to save after each call.',
      body: `
A good confirmation call does five things: it says who is calling, names the product, confirms the full price, checks the address and agrees on a delivery time. It should be short and polite, and it should make it easy for the customer to correct a mistake or say no.

## The script
Change the words to suit your brand, but keep the order.

1. **Greeting:** "Hello, am I speaking with [name]? This is [agent] from [store]. You ordered [product] from us. Is now a good time?"
2. **Order:** "I have one [product] in [color or size]. Is that correct?"
3. **Price:** "The total is [amount], including delivery, and you pay the courier when it arrives."
4. **Address:** "I have [city, district, street]. Is there a landmark that will help the courier find you?"
5. **Timing:** "We expect delivery on [day or period]. Will someone be there to receive it and pay?"
6. **Close:** "Your order is confirmed. The courier will call this number before arriving. Thank you, [name]."

> Say the price as one total. "149 plus delivery" makes the customer do the calculation and creates an argument at the door.

## Why the order matters
Naming the store and product first tells the customer this is not a random sales call. The price comes before the address so that a customer who disagrees can say so early. The delivery time comes last, when they have already agreed to everything else.

## What to say in common situations

| Situation | What to say |
| "I don't remember ordering" | "No problem. It was the [product] from our [Instagram, TikTok or website] page. Would you like me to send you the picture on WhatsApp?" |
| "It's too expensive" | "I understand. The total is [amount] including delivery. Would you still like to receive it?" |
| "I'm busy" | "Of course. What time today should I call you back?" |
| "Can I open it first?" | Give the real inspection policy. Never promise something the courier will not allow. |
| "I want to cancel" | "That's fine, I'll cancel it. May I ask the reason, so we can improve?" |

## Mistakes that damage trust
- Asking for personal details before saying who you are.
- Pressuring a customer who has already said no. A forced yes often becomes a refusal at the door.
- Promising a delivery time you cannot control.
- Adding another product before the original order is confirmed.
- Asking for card numbers, passwords or verification codes. A COD confirmation never needs them.

## When nobody answers
Try again at a different time of day. Between calls, send one short message:

"Hello [name], this is [store]. We are trying to confirm your order for [product], total [amount] with delivery. Reply YES to confirm, or tell us the best time to call."

Set a limit on attempts and use the same limit for every order. Calling the same person all day hurts your reputation more than one lost order.

## Notes to save after every call
- Result: confirmed, call later, no answer or canceled
- Corrected address and landmark
- Preferred delivery day
- Any change to size, color or quantity
- The reason, in the customer's words, if they canceled

These notes help more than the call itself in the long run. When you read a week of cancellation reasons, you can see whether the problem is the ad, the price or the timing. The next step is [improving your delivery rate](post:delivery).
If you sell your own products and need a team to make these calls, [YallahCare](https://yallahsell.com/services/yallacare) handles order confirmation and customer support.

?? How long should a confirmation call take?
:: Long enough to cover the product, price, address and timing. If the details are correct, that is usually a short call. Do not rush a customer who has questions.

?? Can I confirm orders on WhatsApp only?
:: WhatsApp is useful for customers who do not answer calls. A call is better when the address is unclear or the order is expensive, because you can solve problems immediately.

?? Can YallahSell make the calls?
:: Yes. Confirmation calls are part of our dropshipping service. If you ship your own products and only need calls, [YallahCare](https://yallahsell.com/services/yallacare) offers them separately.
`,
    },
    ar: {
      title: 'كتابة نص مكالمة تأكيد يثق به العملاء',
      excerpt:
        'نص جاهز لمكالمة تأكيد طلبات الدفع عند الاستلام، مع ردود للمواقف الشائعة وقائمة بالملاحظات التي تحفظها بعد كل مكالمة.',
      body: `
مكالمة التأكيد الجيدة تفعل خمسة أشياء: تعرّف بالمتصل، وتذكر المنتج، وتؤكد السعر الكامل، وتراجع العنوان، وتتفق على موعد التوصيل. يجب أن تكون قصيرة ومهذبة، وأن تسهّل على العميل تصحيح الخطأ أو الاعتذار.

## نص المكالمة
غيّر الكلمات بما يناسب علامتك، لكن حافظ على الترتيب.

1. **التحية:** "السلام عليكم، معي [الاسم]؟ أنا [اسم الموظف] من [المتجر]. طلبت منا [المنتج]. هل الوقت مناسب؟"
2. **الطلب:** "عندي قطعة واحدة من [المنتج] باللون أو المقاس [كذا]. هل هذا صحيح؟"
3. **السعر:** "الإجمالي [المبلغ] شامل التوصيل، وتدفعه للمندوب عند الاستلام."
4. **العنوان:** "العنوان عندي [المدينة والحي والشارع]. هل يوجد معلم قريب يساعد المندوب؟"
5. **الموعد:** "نتوقع التوصيل يوم [اليوم أو الفترة]. هل سيكون أحد موجوداً للاستلام والدفع؟"
6. **الختام:** "تم تأكيد طلبك. سيتصل المندوب على هذا الرقم قبل وصوله. شكراً لك."

> اذكر السعر كمبلغ واحد. عبارة "149 والتوصيل عليك" تجعل العميل يحسب بنفسه وتخلق خلافاً عند الباب.

## لماذا هذا الترتيب مهم
ذكر المتجر والمنتج في البداية يطمئن العميل أنها ليست مكالمة تسويقية عشوائية. ويأتي السعر قبل العنوان ليعترض العميل مبكراً إن لم يناسبه. أما الموعد فيأتي أخيراً بعد أن وافق على كل شيء.

## ماذا تقول في المواقف الشائعة

| الموقف | ماذا تقول |
| "لا أتذكر أني طلبت" | "لا مشكلة، هو [المنتج] من صفحتنا على [إنستغرام أو تيك توك أو الموقع]. هل أرسل لك الصورة على واتساب؟" |
| "السعر غالٍ" | "أتفهم ذلك. الإجمالي [المبلغ] شامل التوصيل. هل ما زلت ترغب في استلامه؟" |
| "أنا مشغول" | "تفضل. في أي ساعة اليوم أعاود الاتصال بك؟" |
| "هل أفتح الطرد قبل الدفع؟" | اذكر سياسة المعاينة الحقيقية، ولا تعد بشيء لن يسمح به المندوب. |
| "أريد إلغاء الطلب" | "حاضر، سألغيه. هل يمكن أن أعرف السبب لنحسّن خدمتنا؟" |

## أخطاء تضر بالثقة
- طلب بيانات شخصية قبل التعريف بنفسك.
- الضغط على عميل رفض بالفعل. الموافقة تحت الضغط تتحول غالباً إلى رفض عند الباب.
- الوعد بموعد توصيل لا تتحكم فيه.
- عرض منتج إضافي قبل تأكيد الطلب الأصلي.
- طلب أرقام بطاقات أو كلمات مرور أو رموز تحقق. تأكيد الدفع عند الاستلام لا يحتاج إليها أبداً.

## عندما لا يرد أحد
أعد المحاولة في وقت مختلف من اليوم، وأرسل بين المكالمات رسالة واحدة قصيرة:

"مرحباً [الاسم]، معك [المتجر]. نحاول تأكيد طلبك [المنتج] بإجمالي [المبلغ] مع التوصيل. أرسل نعم للتأكيد أو أخبرنا بأفضل وقت للاتصال."

ضع حداً لعدد المحاولات وطبّقه على كل الطلبات. الاتصال بالشخص نفسه طوال اليوم يضر بسمعتك أكثر من خسارة طلب واحد.

## ملاحظات تحفظها بعد كل مكالمة
- النتيجة: مؤكد أو اتصال لاحق أو لا يرد أو ملغي
- العنوان بعد التصحيح والمعلم القريب
- يوم التوصيل المفضل
- أي تغيير في المقاس أو اللون أو الكمية
- سبب الإلغاء بكلمات العميل

هذه الملاحظات تفيدك على المدى الطويل أكثر من المكالمة نفسها. عندما تقرأ أسباب الإلغاء خلال أسبوع سترى إن كانت المشكلة في الإعلان أو السعر أو التوقيت. والخطوة التالية هي [تحسين نسبة التوصيل](post:delivery).
وإذا كنت تبيع منتجاتك الخاصة وتحتاج إلى فريق يجري هذه المكالمات، فإن [YallahCare](https://yallahsell.com/ar/services/yallacare) تتولى تأكيد الطلبات وخدمة العملاء.

?? كم يجب أن تستغرق مكالمة التأكيد؟
:: ما يكفي لتغطية المنتج والسعر والعنوان والموعد. إذا كانت البيانات صحيحة فستكون قصيرة عادة. ولا تستعجل عميلاً لديه أسئلة.

?? هل أكتفي بتأكيد الطلبات على واتساب؟
:: واتساب مفيد لمن لا يرد على المكالمات. لكن المكالمة أفضل عندما يكون العنوان غير واضح أو الطلب مرتفع السعر لأنك تحل المشكلة فوراً.

?? هل تتولى يلا سيل المكالمات؟
:: نعم. مكالمات التأكيد جزء من خدمة الدروبشيبينغ لدينا. وإذا كنت تشحن منتجاتك وتحتاج إلى المكالمات فقط، فإن [YallahCare](https://yallahsell.com/ar/services/yallacare) تقدمها بشكل منفصل.
`,
    },
  },
  {
    slug: 'cutting-return-rates-with-better-packaging-and-inserts',
    en: {
      title: 'Cutting return rates with better packaging and inserts',
      excerpt:
        'Which returns packaging can prevent, which ones it cannot, and a simple checklist for the parcel, the label and the card inside.',
      body: `
Packaging reduces returns when it prevents damage, wrong items and confusion about how to use the product. It does not fix a misleading ad, a wrong address or a customer who changed their mind. Find out why your parcels come back before you spend money on boxes.

## Separate refusals from returns
These are two different problems. A **refusal** happens at the door, before the customer pays. A **return** happens after the customer has paid and opened the product.

| Reason | Can packaging help? | What to fix |
| Product arrived broken | Yes | Inner protection and box size |
| Wrong color, size or item | Yes | Checking and labels at packing |
| Customer could not use it | Yes | A clear instruction card |
| Parcel looked unfamiliar | Yes | Store name on the label or parcel |
| Product did not match the ad | No | The ad and landing page |
| Customer was not available | No | Confirmation and delivery timing |

## Get the basics right
1. **Match the box to the product.** Too much empty space lets it move and break. Too little space passes every impact to the product.
2. **Protect the weak point.** Screens, pumps, glass and corners need their own protection, not only a layer around the box.
3. **Seal liquids.** Close the lid firmly, then use a separate sealed bag so that one leak does not ruin the parcel.
4. **Test it.** Pack one unit, shake it, turn it over and drop it from table height. Open it and see what moved.

## Help the customer recognize the parcel
Many customers order from an ad and forget the store name. If the parcel shows a name they do not know, they may refuse it. Use the same store name in the ad, the confirmation call and on the parcel. For private items, use a neutral description and tell the customer on the call what name to expect.

## What to put on the insert
One small card is enough. Include:

- The product name and a short thank-you
- Three or four steps for first use, with simple drawings if possible
- One warning about the most common mistake
- How to contact you if something is wrong
- The real return conditions

Write it in the language your customer reads. In the Gulf, that usually means Arabic first, with English if your buyers need it.

> Put the contact number where the customer sees it first. A customer who can reach you may accept help or an exchange instead of asking for a refund.

## What to leave out
Do not offer money or gifts in exchange for five-star reviews. Many platforms ban it, and customers notice. Do not promise a guarantee you do not provide. Avoid a pile of flyers, because the useful card gets thrown away with them.

## If a fulfillment company packs for you
You may not control the box, so ask before you plan anything. Find out how the product is protected, whether items are checked before packing, and whether you can add a card. Send photos of damaged parcels with the order number, so the team can find the cause instead of guessing.

## Measure whether it worked
Change the packaging for one product only. Compare the number of damage and "how do I use it" complaints before and after, using a similar number of delivered orders. If those complaints do not fall, packaging was not the problem.

For refusals at the door, start with our guide to [raising your delivery rate](post:delivery).
If you need somewhere to store, pack and ship your own products in the Gulf, look at [YallahShip](https://yallahsell.com/services/yallaship).

?? Is branded packaging worth it for a new store?
:: Usually not at the start. A clean, strong parcel with a clear store name does most of the job. Consider branded boxes once a product sells steadily.

?? Should I put the invoice inside the parcel?
:: Follow the rules in the country you sell in. An invoice also helps the customer with exchanges, because it proves what was ordered.

?? What is the most useful insert?
:: A short instruction card with a contact number. It answers the question that would otherwise become a complaint.
`,
    },
    ar: {
      title: 'تقليل المرتجعات بتغليف أفضل وبطاقات داخل الطرد',
      excerpt:
        'ما المرتجعات التي يمنعها التغليف وما التي لا يمنعها، مع قائمة بسيطة للطرد والملصق والبطاقة المرفقة.',
      body: `
يقلل التغليف المرتجعات عندما يمنع التلف وخطأ المنتج وحيرة العميل في الاستخدام. لكنه لا يصلح إعلاناً مضللاً ولا عنواناً خاطئاً ولا عميلاً غيّر رأيه. اعرف سبب عودة الطرود قبل أن تنفق على الصناديق.

## فرّق بين الرفض والإرجاع
هاتان مشكلتان مختلفتان. **الرفض** يحدث عند الباب قبل الدفع، و**الإرجاع** يحدث بعد أن يدفع العميل ويفتح المنتج.

| السبب | هل يساعد التغليف؟ | ما الذي تصلحه |
| وصل المنتج مكسوراً | نعم | الحماية الداخلية ومقاس الصندوق |
| لون أو مقاس أو منتج خاطئ | نعم | الفحص والملصقات عند التجهيز |
| لم يعرف العميل طريقة الاستخدام | نعم | بطاقة تعليمات واضحة |
| الطرد يبدو غير مألوف | نعم | اسم المتجر على الملصق أو الطرد |
| المنتج لا يطابق الإعلان | لا | الإعلان وصفحة الهبوط |
| العميل غير موجود | لا | التأكيد وموعد التوصيل |

## ابدأ بالأساسيات
1. **اختر صندوقاً بحجم المنتج.** الفراغ الكبير يجعله يتحرك وينكسر، والضيق ينقل كل صدمة إليه.
2. **احمِ نقطة الضعف.** الشاشات والمضخات والزجاج والزوايا تحتاج إلى حماية خاصة وليس طبقة حول الصندوق فقط.
3. **أغلق السوائل بإحكام.** أغلق الغطاء جيداً ثم ضع المنتج في كيس محكم حتى لا يفسد التسرب الطرد كله.
4. **اختبر الطرد.** جهّز قطعة واحدة وهزّها واقلبها وأسقطها من ارتفاع الطاولة، ثم افتحها وانظر ماذا تحرّك.

## ساعد العميل على التعرف على الطرد
كثير من العملاء يطلبون من إعلان وينسون اسم المتجر. إذا ظهر على الطرد اسم لا يعرفونه فقد يرفضونه. استخدم اسم المتجر نفسه في الإعلان والمكالمة والطرد. وللمنتجات الخاصة استخدم وصفاً محايداً وأخبر العميل في المكالمة بالاسم الذي سيراه.

## ماذا تكتب في البطاقة
بطاقة صغيرة واحدة تكفي، وتشمل:

- اسم المنتج وعبارة شكر قصيرة
- ثلاث أو أربع خطوات لأول استخدام مع رسوم بسيطة إن أمكن
- تحذيراً واحداً من الخطأ الأكثر شيوعاً
- طريقة التواصل معك عند وجود مشكلة
- شروط الإرجاع الحقيقية

اكتبها باللغة التي يقرؤها عميلك. في الخليج تكون العربية أولاً في العادة، مع الإنجليزية إذا احتاج إليها عملاؤك.

> ضع رقم التواصل في أول مكان يراه العميل. من يستطيع الوصول إليك قد يقبل المساعدة أو الاستبدال بدلاً من طلب استرداد المبلغ.

## ما الذي تتجنبه
لا تعرض مالاً أو هدايا مقابل تقييم خمس نجوم، فكثير من المنصات تمنع ذلك والعملاء يلاحظونه. ولا تعد بضمان لا تقدمه. وتجنب كومة المنشورات لأن البطاقة المفيدة سترمى معها.

## إذا كانت شركة أخرى تجهّز طلباتك
قد لا تتحكم في الصندوق، فاسأل قبل أن تخطط. اعرف كيف يُحمى المنتج وهل يُفحص قبل التغليف وهل يمكنك إضافة بطاقة. وأرسل صور الطرود التالفة مع رقم الطلب ليعرف الفريق السبب بدلاً من التخمين.

## قِس النتيجة
غيّر تغليف منتج واحد فقط، وقارن عدد شكاوى التلف وطريقة الاستخدام قبل التغيير وبعده لعدد متقارب من الطلبات المسلّمة. إذا لم تنخفض الشكاوى فالتغليف لم يكن المشكلة.

أما الرفض عند الباب فابدأ له بدليل [رفع نسبة التوصيل](post:delivery).
وإذا كنت تحتاج إلى جهة تخزّن منتجاتك وتغلّفها وتشحنها في الخليج، فاطّلع على [YallahShip](https://yallahsell.com/ar/services/yallaship).

?? هل يستحق التغليف المطبوع بالعلامة التجارية التكلفة لمتجر جديد؟
:: في الغالب لا في البداية. طرد نظيف ومتين يحمل اسم متجر واضح يؤدي معظم المهمة. فكّر في الصناديق المطبوعة عندما تستقر مبيعات المنتج.

?? هل أضع الفاتورة داخل الطرد؟
:: اتبع أنظمة الدولة التي تبيع فيها. والفاتورة تساعد العميل أيضاً عند الاستبدال لأنها تثبت ما طلبه.

?? ما أكثر بطاقة مفيدة داخل الطرد؟
:: بطاقة تعليمات قصيرة مع رقم تواصل، لأنها تجيب عن السؤال قبل أن يتحول إلى شكوى.
`,
    },
  },
];
