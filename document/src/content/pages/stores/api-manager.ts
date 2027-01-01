import type { DocPage } from "../../types";

const page: DocPage = {
  slug: "stores/api-manager",
  title: { en: "API Manager", ar: "مدير الـ API" },
  summary: {
    en: "Connect your own website or software to the platform: you call us with a key, and we call you with products and order updates.",
    ar: "اربط موقعك أو برنامجك بالمنصة: تتصل بنا باستخدام مفتاح، ونتصل بك لإرسال المنتجات وتحديثات الطلبات.",
  },
  source: [
    "frontend/src/components/api-manager/DocumentationDialog.tsx",
    "frontend/src/components/api-manager/ApiManagerShell.tsx",
  ],
  blocks: [
    { kind: "h", level: 2, id: "big-picture", text: { en: "The big picture", ar: "الصورة العامة" } },
    {
      kind: "p",
      text: {
        en: "Our platform and **your own website or software** are two shops across the street from each other. They need to talk. An **API** is simply the phone line between them. The API Manager controls **four phone lines**:",
        ar: "منصتنا و**موقعك أو برنامجك الخاص** مثل متجرين متقابلين، ويحتاجان إلى التحدث. الـ **API** هو ببساطة خط الهاتف بينهما. يتحكم مدير الـ API في **أربعة خطوط**:",
      },
    },
    {
      kind: "table",
      head: [
        { en: "Line", ar: "الخط" },
        { en: "Who calls", ar: "من يتصل" },
        { en: "What it does", ar: "ماذا يفعل" },
      ],
      rows: [
        [
          { en: "API key (Settings)", ar: "مفتاح الـ API (الإعدادات)" },
          { en: "==You call us==", ar: "==أنت تتصل بنا==" },
          { en: "Your key lets your software ask us for products and orders.", ar: "يتيح مفتاحك لبرنامجك أن يطلب منا المنتجات والطلبات." },
        ],
        [
          { en: "Products Feed", ar: "تغذية المنتجات" },
          { en: "==We call you==", ar: "==نحن نتصل بك==" },
          { en: "Every day we send your system all our drop-shipping products.", ar: "كل يوم نرسل إلى نظامك جميع منتجات الدروب شيبينج لدينا." },
        ],
        [
          { en: "Insert Order", ar: "إدراج طلب" },
          { en: "==You call us==", ar: "==أنت تتصل بنا==" },
          { en: "Your website sends us a new customer order and we create it automatically.", ar: "يرسل موقعك طلب عميل جديدًا وننشئه تلقائيًا." },
        ],
        [
          { en: "Order Status", ar: "حالة الطلب" },
          { en: "==We call you==", ar: "==نحن نتصل بك==" },
          { en: "Whenever one of your orders changes status, we tell your system.", ar: "كلما تغيرت حالة أحد طلباتك نُبلغ نظامك." },
        ],
      ],
    },
    {
      kind: "note",
      tone: "success",
      title: { en: "Two words you will see everywhere", ar: "كلمتان ستراهما في كل مكان" },
      text: {
        en: "**Request** = one phone call (a message sent). **Payload** = the information inside that message, written as `JSON` — plain text in curly braces such as `{ \"name\": \"Ahmed\" }`.",
        ar: "**الطلب (Request)** = اتصال واحد (رسالة مرسلة). **الحمولة (Payload)** = المعلومات داخل الرسالة، مكتوبة بصيغة `JSON` — نص عادي بين أقواس معقوفة مثل `{ \"name\": \"Ahmed\" }`.",
      },
    },
    {
      kind: "p",
      text: {
        en: "Want every endpoint with a live try-it box? Open the [full API reference (Swagger)](https://api.yallahsell.com/docs).",
        ar: "تريد كل نقاط الاتصال مع تجربة مباشرة؟ افتح [المرجع الكامل للـ API (Swagger)](https://api.yallahsell.com/docs).",
      },
    },

    { kind: "h", level: 2, id: "settings", text: { en: "Settings tab", ar: "تبويب الإعدادات" } },
    {
      kind: "p",
      text: {
        en: "This is where you tell us **who you are** and **where your system lives**.",
        ar: "هنا تخبرنا **من أنت** و**أين يوجد نظامك**.",
      },
    },
    {
      kind: "fields",
      rows: [
        { name: { en: "Store name", ar: "اسم المتجر" }, desc: { en: "Any name you like, only for you to recognise it.", ar: "أي اسم تريده، لتتعرف عليه أنت فقط." } },
        {
          name: { en: "Base URL", ar: "الرابط الأساسي" },
          desc: {
            en: "The address of your own server, always starting with `https://`, for example `https://api.myshop.com`. We add the rest (like `/products`) on the other tabs.",
            ar: "عنوان خادمك أنت، ويبدأ دائمًا بـ `https://`، مثل `https://api.myshop.com`. نضيف الباقي (مثل `/products`) في التبويبات الأخرى.",
          },
        },
        {
          name: { en: "Credentials (headers)", ar: "بيانات الاعتماد (الترويسات)" },
          desc: {
            en: "If your server asks for a password, add it as a name and a value, for example name `X-Api-Key` and value `my-secret-123`. We attach it to every call we make to you. Values are stored encrypted and shown masked.",
            ar: "إذا كان خادمك يطلب كلمة سر، أضفها كاسم وقيمة، مثل الاسم `X-Api-Key` والقيمة `my-secret-123`. نرفقها بكل اتصال نجريه بك. تُخزَّن القيم مشفرة وتظهر مخفية.",
          },
        },
        {
          name: { en: "Signing secret", ar: "سر التوقيع" },
          desc: {
            en: "A private code that proves a call really came from us (see Order Status). Press **Show** to read it.",
            ar: "رمز خاص يثبت أن الاتصال جاء منا فعلًا (انظر حالة الطلب). اضغط **إظهار** لقراءته.",
          },
        },
      ],
    },
    {
      kind: "note",
      tone: "info",
      title: { en: "One store per merchant", ar: "متجر واحد لكل تاجر" },
      text: {
        en: "You can have exactly **one** store here. You fill the form once, and afterwards you can only edit it.",
        ar: "يمكنك امتلاك **متجر واحد** فقط هنا. تملأ النموذج مرة واحدة، وبعدها يمكنك تعديله فقط.",
      },
    },
    {
      kind: "note",
      tone: "warn",
      title: { en: "Delete store", ar: "حذف المتجر" },
      text: {
        en: "Deleting the store stops the daily product push and the order-status calls immediately.",
        ar: "حذف المتجر يوقف إرسال المنتجات اليومي ومكالمات حالة الطلب فورًا.",
      },
    },

    { kind: "h", level: 2, id: "api-key", text: { en: "Your API key (you call us)", ar: "مفتاح الـ API (أنت تتصل بنا)" } },
    {
      kind: "p",
      text: {
        en: "The key is a long secret that starts with `ysk_`. Put it in a header called `x-api-key` on every call. Our public API lives at `https://api.yallahsell.com`.",
        ar: "المفتاح سر طويل يبدأ بـ `ysk_`. ضعه في ترويسة اسمها `x-api-key` في كل اتصال. واجهتنا العامة على `https://api.yallahsell.com`.",
      },
    },
    {
      kind: "code",
      lang: "bash",
      code: `# Ask for products
curl "https://api.yallahsell.com/v1/products" \\
  -H "x-api-key: ysk_YOUR_KEY_HERE"`,
    },
    {
      kind: "code",
      lang: "bash",
      code: `# Look up orders by your own reference
curl -X POST "https://api.yallahsell.com/v1/orders/bulk/find" \\
  -H "x-api-key: ysk_YOUR_KEY_HERE" \\
  -H "Content-Type: application/json" \\
  -d '{ "by": "reference", "values": ["ORD-10254", "ORD-10255"] }'`,
    },
    {
      kind: "code",
      lang: "bash",
      code: `# Send many orders at once (needs "Bulk orders API" allowed)
curl -X POST "https://api.yallahsell.com/v1/orders/bulk/import" \\
  -H "x-api-key: ysk_YOUR_KEY_HERE" \\
  -H "Content-Type: application/json" \\
  -d '{
    "country": "SA",
    "orders": [{
      "reference": "ORD-10254",
      "name": "Ahmed Ali",
      "phone": "+966501234567",
      "city": "Riyadh",
      "address": "King Fahd Rd, building 12",
      "national_address": "RRRD2929",
      "note": "Call before arriving.",
      "amount": 250,
      "products": [{ "sku": "SA-SC-177", "quantity": 2 }]
    }]
  }'`,
    },
    {
      kind: "list",
      items: [
        { en: "**Calls this hour** — you get a limited number of calls per hour (20 unless we raise it). Go over and the key is paused for a while.", ar: "**الاتصالات هذه الساعة** — لديك عدد محدود من الاتصالات في الساعة (20 ما لم نرفعه). عند تجاوزه يتوقف المفتاح لفترة." },
        { en: "**Catalogue API / Bulk orders API** — extra powers that our team switches on for you.", ar: "**واجهة الكتالوج / واجهة الطلبات الجماعية** — صلاحيات إضافية يفعّلها فريقنا لك." },
        { en: "**Regenerate** — creates a brand-new key. The old key dies ==immediately==. The new one is shown **only once** — copy it.", ar: "**إعادة التوليد** — تنشئ مفتاحًا جديدًا. المفتاح القديم يتوقف ==فورًا==. يظهر الجديد **مرة واحدة فقط** — انسخه." },
        { en: "**Delete key** — you lose API access at once, and only our team can issue a new key.", ar: "**حذف المفتاح** — تفقد الوصول فورًا، ولا يستطيع إصدار مفتاح جديد إلا فريقنا." },
      ],
    },
    {
      kind: "note",
      tone: "danger",
      title: { en: "Never share your key", ar: "لا تشارك مفتاحك أبدًا" },
      text: {
        en: "Use it only from your server, never inside a public web page or mobile app. If it leaks, press **Regenerate**.",
        ar: "استخدمه من خادمك فقط، وليس داخل صفحة ويب عامة أو تطبيق جوال. إذا تسرب اضغط **إعادة التوليد**.",
      },
    },
    {
      kind: "table",
      head: [
        { en: "Answer", ar: "الرد" },
        { en: "Meaning", ar: "المعنى" },
      ],
      rows: [
        [{ en: "`401`", ar: "`401`" }, { en: "Wrong or missing key.", ar: "مفتاح خاطئ أو مفقود." }],
        [{ en: "`403`", ar: "`403`" }, { en: "That power is not switched on.", ar: "هذه الصلاحية غير مفعّلة." }],
        [{ en: "`429`", ar: "`429`" }, { en: "Too many calls this hour.", ar: "اتصالات كثيرة جدًا هذه الساعة." }],
        [{ en: "`422`", ar: "`422`" }, { en: "Something in your data is wrong — the message tells you what.", ar: "خطأ في بياناتك — الرسالة توضح السبب." }],
      ],
    },

    { kind: "h", level: 2, id: "feed", text: { en: "Products Feed (we call you)", ar: "تغذية المنتجات (نحن نتصل بك)" } },
    {
      kind: "p",
      text: {
        en: "Once a day, at **06:00 Cairo time**, we send **all our drop-shipping products** to your server — in batches of up to **50 products per call** — so your shop stays up to date without you doing anything.",
        ar: "مرة يوميًا، الساعة **06:00 بتوقيت القاهرة**، نرسل **جميع منتجات الدروب شيبينج** إلى خادمك — على دفعات تصل إلى **50 منتجًا في الاتصال** — ليبقى متجرك محدّثًا دون أي جهد منك.",
      },
    },
    {
      kind: "p",
      text: {
        en: "We call `POST` (or PUT/PATCH) on `Base URL + endpoint`, with your credentials headers and our signature headers. Your server must answer with a `2xx` status (like `200`) to say “got it”.",
        ar: "نستدعي `POST` (أو PUT/PATCH) على `الرابط الأساسي + نقطة الاتصال`، مع ترويسات بيانات اعتمادك وترويسات التوقيع الخاصة بنا. يجب أن يرد خادمك بحالة `2xx` (مثل `200`) ليؤكد الاستلام.",
      },
    },
    {
      kind: "code",
      lang: "json",
      code: `{
  "products": [
    {
      "title": "Wireless Earbuds",
      "description": "Bluetooth 5.3, 24h battery",
      "images": ["https://.../1.jpg"],
      "countries": ["SA", "AE"],
      "skus": [
        { "sku": "SA-EB-001", "price": 99, "stock": 120, "country": "SA", "currency": "SAR" }
      ]
    }
  ]
}`,
    },
    {
      kind: "code",
      lang: "http",
      code: `Content-Type: application/json
X-Yallahsell-Timestamp: 1763100000
X-Yallahsell-Signature: v1=9f2c…(hex)
X-Api-Key: <your credential from Settings>`,
    },
    {
      kind: "list",
      items: [
        { en: "**Daily push ON/OFF** — shown here, switched by our team (it only turns on after a successful test).", ar: "**الإرسال اليومي مفعّل/متوقف** — يظهر هنا ويبدّله فريقنا (لا يعمل إلا بعد اختبار ناجح)." },
        { en: "**Filters** — choose which products we send: search, type (Dropshipping, your own Services, or All), country, category and availability. With no filter we send every drop-shipping product. Press **Preview** to see a sample, then **Save**. After you change the filters, the next push sends all matching products again. Products you already received that no longer match stay on your side and get no more updates.", ar: "**الفلاتر** — اختر المنتجات التي نرسلها: البحث، النوع (دروب شيبينج أو خدماتك أنت أو الكل)، الدولة، الفئة والتوفر. بدون فلتر نرسل جميع منتجات الدروب شيبينج. اضغط **Preview** لترى عينة ثم **Save**. بعد تغيير الفلاتر يرسل الإرسال التالي كل المنتجات المطابقة من جديد. المنتجات التي وصلتك سابقًا ولم تعد مطابقة تبقى لديك ولا تصلها تحديثات." },
        { en: "**Send test request** — sends a small sample to your endpoint right now so you can check it works.", ar: "**إرسال طلب تجريبي** — يرسل عينة صغيرة إلى نقطة الاتصال فورًا لتتأكد من أنها تعمل." },
      ],
    },

    { kind: "h", level: 2, id: "insert", text: { en: "Insert Order (you call us)", ar: "إدراج طلب (أنت تتصل بنا)" } },
    {
      kind: "p",
      text: {
        en: "This is how your website drops a customer order into our system. It works with a **Custom integration** (create one in Stores → Integrations). Each integration has its own **webhook URL** and a secret **token**.",
        ar: "هكذا يرسل موقعك طلب العميل إلى نظامنا. يعمل مع **ربط مخصص** (أنشئ واحدًا من المتاجر ← الربط). لكل ربط **رابط webhook** خاص به و**رمز** سري.",
      },
    },
    {
      kind: "steps",
      items: [
        { title: { en: "Pick your integration", ar: "اختر الربط" }, body: { en: "Use the small buttons at the top of the tab (you may have several).", ar: "استخدم الأزرار الصغيرة أعلى التبويب (قد يكون لديك عدة روابط)." } },
        { title: { en: "Enter the token", ar: "أدخل الرمز" }, body: { en: "Type or paste it. We never store it in readable form — forgot it? Press **Regenerate**; the old one stops working.", ar: "اكتبه أو الصقه. لا نخزنه بشكل مقروء — نسيته؟ اضغط **إعادة التوليد**؛ سيتوقف القديم." } },
        { title: { en: "Signing secret", ar: "سر التوقيع" }, body: { en: "If signing is on, also type the signing secret (or **Generate** one).", ar: "إذا كان التوقيع مفعّلًا، أدخل سر التوقيع أيضًا (أو **ولّد** واحدًا)." } },
        { title: { en: "Send a test order", ar: "أرسل طلبًا تجريبيًا" }, body: { en: "Fill the small form — the cURL box updates live and already contains your real webhook address. Press **Send test order**.", ar: "املأ النموذج الصغير — يتحدث مربع cURL مباشرة ويحتوي على عنوان webhook الحقيقي. اضغط **إرسال طلب تجريبي**." } },
      ],
    },
    {
      kind: "code",
      lang: "bash",
      code: `curl -X POST "https://YOUR_WEBHOOK_HOST/webhook/custom/INTEGRATION_ID?t=YOUR_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "order_no": "ORD-10254",
    "customer": "Ahmed Ali",
    "mobile": "0501234567",
    "city": "Riyadh",
    "address": "King Fahd Rd, building 12",
    "national_address": "RRRD2929",
    "note": "Call before arriving.",
    "total": 250,
    "products": [{ "code": "SA-SC-177", "qty": 2, "price": 100 }]
  }'`,
    },
    {
      kind: "note",
      tone: "info",
      title: { en: "Your names, our meaning", ar: "أسماؤك ومعانينا" },
      text: {
        en: "The **Payload** section at the bottom lets you choose what your system calls each field (left side is ours, right side is yours). Need something extra, like a coupon code? Add it as an **extra field** — we keep it with the order. Press **Save payload** to apply.",
        ar: "يتيح لك قسم **الحمولة** في الأسفل اختيار اسم كل حقل في نظامك (اليسار لنا واليمين لك). تحتاج شيئًا إضافيًا مثل كود خصم؟ أضفه كـ **حقل إضافي** — نحتفظ به مع الطلب. اضغط **حفظ الحمولة** للتطبيق.",
      },
    },
    { kind: "h", level: 3, id: "signed", text: { en: "Signed requests (extra safe)", ar: "الطلبات الموقّعة (أمان إضافي)" } },
    {
      kind: "p",
      text: {
        en: "If a signing secret exists, each call must carry the time and a signature: `HMAC-SHA256` of `timestamp + \".\" + body`, written in hex. Calls older than 5 minutes are refused.",
        ar: "إذا وُجد سر توقيع، يجب أن يحمل كل اتصال الوقت وتوقيعًا: `HMAC-SHA256` للنص `timestamp + \".\" + body` بصيغة hex. تُرفض الاتصالات الأقدم من 5 دقائق.",
      },
    },
    {
      kind: "code",
      lang: "bash",
      code: `TOKEN='YOUR_TOKEN'
SECRET='YOUR_SIGNING_SECRET'
BODY='{"order_no":"ORD-10254","customer":"Ahmed Ali","mobile":"0501234567","city":"Riyadh","address":"King Fahd Rd","national_address":"RRRD2929","note":"Call before arriving.","total":250,"products":[{"code":"SA-SC-177","qty":2,"price":100}]}'
TS=$(date +%s)
SIG=$(printf '%s.%s' "$TS" "$BODY" | openssl dgst -sha256 -hmac "$SECRET" | awk '{print $NF}')
curl -X POST "https://YOUR_WEBHOOK_HOST/webhook/custom/INTEGRATION_ID?t=$TOKEN" \\
  -H 'Content-Type: application/json' \\
  -H "X-Timestamp: $TS" \\
  -H "X-Signature: $SIG" \\
  -d "$BODY"`,
    },
    {
      kind: "note",
      tone: "success",
      title: { en: "What happens next", ar: "ماذا يحدث بعد ذلك" },
      text: {
        en: "We answer `200` straight away (“received”), then build the order in the background — the same way as an order typed in the dashboard. Send the same order number twice and the second one is ignored, so retrying is safe.",
        ar: "نرد بـ `200` فورًا (“تم الاستلام”)، ثم ننشئ الطلب في الخلفية — تمامًا كطلب مُدخل من لوحة التحكم. إذا أرسلت رقم الطلب نفسه مرتين يُتجاهل الثاني، فإعادة المحاولة آمنة.",
      },
    },
    {
      kind: "note",
      tone: "warn",
      title: { en: "A test order is a real order", ar: "الطلب التجريبي طلب حقيقي" },
      text: {
        en: "**Send test order** really creates an order in your account. Keep the `TEST-` start of the reference so you can find it and cancel it. Only our team can disable an integration; you can still see its status.",
        ar: "**إرسال طلب تجريبي** ينشئ طلبًا حقيقيًا في حسابك. أبقِ بداية المرجع `TEST-` لتجده وتلغيه. فريقنا فقط يستطيع تعطيل الربط؛ ويمكنك رؤية حالته.",
      },
    },

    { kind: "h", level: 2, id: "status", text: { en: "Order Status (we call you)", ar: "حالة الطلب (نحن نتصل بك)" } },
    {
      kind: "p",
      text: {
        en: "Every time **any of your orders changes status** (for example `pending` → `confirmed`), we send **one call** to your endpoint. Same four fields every time — nothing to set up per status.",
        ar: "في كل مرة **تتغير فيها حالة أي طلب لديك** (مثل `pending` ← `confirmed`) نرسل **اتصالًا واحدًا** إلى نقطة الاتصال. نفس الحقول الأربعة دائمًا — لا إعداد لكل حالة.",
      },
    },
    {
      kind: "code",
      lang: "json",
      code: `{
  "reference": "1048821",
  "ext_reference": "ORD-10254",
  "status_from": "pending",
  "status_to": "confirmed"
}`,
    },
    {
      kind: "fields",
      rows: [
        { name: { en: "reference", ar: "reference" }, desc: { en: "Our order number.", ar: "رقم الطلب لدينا." } },
        { name: { en: "ext_reference", ar: "ext_reference" }, desc: { en: "Your order number (empty if the order has none).", ar: "رقم طلبك أنت (فارغ إن لم يكن للطلب رقم)." } },
        { name: { en: "status_from / status_to", ar: "status_from / status_to" }, desc: { en: "The old and new status.", ar: "الحالة القديمة والجديدة." } },
      ],
    },
    {
      kind: "p",
      text: {
        en: "Answer with a `2xx` status. If you answer anything else (or your server is down) we try again after 1 min, 5 min, 30 min, 2 h, 6 h, 12 h and 24 h. After 8 failed tries the call is marked ~~failed for good~~ (you will see the count on the tab).",
        ar: "رد بحالة `2xx`. إذا رددت بغير ذلك (أو كان خادمك متوقفًا) نعيد المحاولة بعد دقيقة، 5 دقائق، 30 دقيقة، ساعتين، 6 ساعات، 12 ساعة و24 ساعة. بعد 8 محاولات فاشلة يُعلَّم الاتصال ~~فاشلًا نهائيًا~~ (ترى العدد في التبويب).",
      },
    },
    {
      kind: "note",
      tone: "info",
      title: { en: "Webhook ON / OFF", ar: "الـ Webhook مفعّل / متوقف" },
      text: {
        en: "You can see if it is on. Our team switches it on, and only after a successful test with the current settings.",
        ar: "يمكنك رؤية ما إذا كان مفعّلًا. يفعّله فريقنا فقط بعد اختبار ناجح بالإعدادات الحالية.",
      },
    },

    { kind: "h", level: 2, id: "verify", text: { en: "Verify a call is really from us", ar: "تحقق أن الاتصال جاء منا فعلًا" } },
    {
      kind: "p",
      text: {
        en: "Anyone on the internet can send a request to your endpoint and claim to be us. ==Every call we make to you is signed== — the Products Feed, Order Status and the test buttons alike. Check the signature **before** you trust the body. If it does not match, answer `401` and ignore the call.",
        ar: "يستطيع أي شخص على الإنترنت إرسال طلب إلى نقطة الاتصال لديك وادّعاء أنه نحن. ==كل اتصال نجريه بك موقّع== — تغذية المنتجات وحالة الطلب وأزرار الاختبار. تحقق من التوقيع **قبل** أن تثق بالمحتوى. إذا لم يتطابق فرد بـ `401` وتجاهل الاتصال.",
      },
    },
    { kind: "h", level: 3, id: "how-built", text: { en: "How the signature is built", ar: "كيف يُبنى التوقيع" } },
    {
      kind: "p",
      text: {
        en: "Nothing is hidden. For **every call we send**, our server does exactly this, in this order:",
        ar: "لا شيء مخفي. في **كل اتصال نرسله** يفعل خادمنا هذا بالضبط وبهذا الترتيب:",
      },
    },
    {
      kind: "steps",
      items: [
        { title: { en: "Take the body", ar: "نأخذ المحتوى" }, body: { en: "The JSON we are about to send, as one compact text (no extra spaces or line breaks) — exactly the bytes that go on the wire.", ar: "الـ JSON الذي سنرسله، كنص مضغوط واحد (دون مسافات أو أسطر زائدة) — البايتات نفسها التي تُرسل فعليًا." } },
        { title: { en: "Take the time", ar: "نأخذ الوقت" }, body: { en: "The current Unix time in whole seconds, as text, e.g. `1700000000`. It is sent to you in the `X-Yallahsell-Timestamp` header.", ar: "وقت Unix الحالي بالثواني الكاملة كنص، مثل `1700000000`. يصلك في ترويسة `X-Yallahsell-Timestamp`." } },
        { title: { en: "Glue them with a dot", ar: "نربطهما بنقطة" }, body: { en: "`message = timestamp + \".\" + body`. The time is inside the message, so nobody can reuse an old signature with a new time.", ar: "`message = timestamp + \".\" + body`. الوقت داخل الرسالة، فلا يستطيع أحد إعادة استخدام توقيع قديم مع وقت جديد." } },
        { title: { en: "Sign with your store's secret", ar: "نوقّع بسر متجرك" }, body: { en: "`HMAC-SHA256(key = your signing secret, data = message)` → 32 bytes, written as **64 lowercase hex characters**. The key is the `whsec_…` secret of **your store** (Settings tab → Signing secret → Show). It is unique per store and never changes unless we tell you.", ar: "`HMAC-SHA256(المفتاح = سر التوقيع الخاص بك، البيانات = message)` ← 32 بايت تُكتب كـ **64 حرف hex صغيرة**. المفتاح هو السر `whsec_…` الخاص بـ **متجرك** (تبويب الإعدادات ← سر التوقيع ← إظهار). فريد لكل متجر ولا يتغير ما لم نبلغك." } },
        { title: { en: "Put `v1=` in front", ar: "نضيف `v1=` في البداية" }, body: { en: "The header value is `v1=` + the 64 hex characters. `v1` is the version of our signing scheme, so we can improve it later without breaking you.", ar: "قيمة الترويسة هي `v1=` + الـ 64 حرف hex. `v1` هو إصدار نظام التوقيع لدينا، لنتمكن من تطويره لاحقًا دون كسر تكاملك." } },
        { title: { en: "Send", ar: "نرسل" }, body: { en: "Your credential headers plus `X-Yallahsell-Timestamp` and `X-Yallahsell-Signature`. ==The secret itself is never sent== — only the result of the calculation.", ar: "ترويسات بيانات اعتمادك بالإضافة إلى `X-Yallahsell-Timestamp` و`X-Yallahsell-Signature`. ==السر نفسه لا يُرسل أبدًا== — فقط نتيجة الحساب." } },
      ],
    },
    {
      kind: "p",
      text: {
        en: "To verify, you repeat steps 3 to 5 on your side with the same secret. Same inputs give the same output, so if your result equals the header, only someone holding the secret could have sent it — and the body was not changed on the way.",
        ar: "للتحقق تكرر الخطوات من 3 إلى 5 عندك بالسر نفسه. المدخلات نفسها تعطي المخرجات نفسها، فإذا طابقت نتيجتك الترويسة فلا يستطيع إرسالها إلا من يملك السر — والمحتوى لم يتغير في الطريق.",
      },
    },
    {
      kind: "code",
      lang: "text",
      code: `secret    = whsec_test_secret
timestamp = 1700000000
body      = {"reference":"1048821","status_to":"confirmed"}

message   = 1700000000.{"reference":"1048821","status_to":"confirmed"}
hmac      = c179226864bd951f510c2c64fca29d25b261dfffd1fec3e92117388b0241cff7
header    = X-Yallahsell-Signature: v1=c179226864bd951f510c2c64fca29d25b261dfffd1fec3e92117388b0241cff7`,
    },
    {
      kind: "table",
      head: [
        { en: "You need", ar: "ما تحتاجه" },
        { en: "Where it comes from", ar: "مصدره" },
      ],
      rows: [
        [{ en: "**Signing secret**", ar: "**سر التوقيع**" }, { en: "Settings tab → Signing secret → **Show**. It starts with `whsec_`. Keep it on your server only.", ar: "تبويب الإعدادات ← سر التوقيع ← **إظهار**. يبدأ بـ `whsec_`. احتفظ به على خادمك فقط." }],
        [{ en: "**Timestamp**", ar: "**الطابع الزمني**" }, { en: "Header `X-Yallahsell-Timestamp` — Unix seconds, e.g. `1700000000`.", ar: "الترويسة `X-Yallahsell-Timestamp` — ثوانٍ بنظام Unix، مثل `1700000000`." }],
        [{ en: "**Signature**", ar: "**التوقيع**" }, { en: "Header `X-Yallahsell-Signature` — looks like `v1=` followed by 64 hex characters.", ar: "الترويسة `X-Yallahsell-Signature` — تبدو `v1=` متبوعة بـ 64 حرف hex." }],
        [{ en: "**Raw body**", ar: "**المحتوى الخام**" }, { en: "The exact bytes we sent, ==before== you parse the JSON. Re-serialising the JSON changes the bytes and breaks the check.", ar: "البايتات التي أرسلناها بالضبط، ==قبل== تحليل الـ JSON. إعادة تحويل الـ JSON تغيّر البايتات وتفسد التحقق." }],
      ],
    },
    {
      kind: "steps",
      items: [
        { title: { en: "Read the two headers and the raw body", ar: "اقرأ الترويستين والمحتوى الخام" }, body: { en: "If either header is missing, reject with `401`.", ar: "إذا غابت إحداهما فارفض بـ `401`." } },
        { title: { en: "Reject old calls", ar: "ارفض الاتصالات القديمة" }, body: { en: "If the timestamp differs from your clock by more than **300 seconds (5 minutes)**, reject. This stops someone replaying a captured call.", ar: "إذا اختلف الطابع الزمني عن ساعتك بأكثر من **300 ثانية (5 دقائق)** فارفض. هذا يمنع إعادة تشغيل اتصال تم التقاطه." } },
        { title: { en: "Build the text to sign", ar: "ابنِ النص المراد توقيعه" }, body: { en: "`timestamp` + a dot `.` + `raw body`, e.g. `1700000000.{\"reference\":\"1048821\"}`.", ar: "`timestamp` + نقطة `.` + `المحتوى الخام`، مثل `1700000000.{\"reference\":\"1048821\"}`." } },
        { title: { en: "Compute the HMAC", ar: "احسب الـ HMAC" }, body: { en: "HMAC-SHA256 of that text, with your signing secret as the key, written as lowercase hex. Put `v1=` in front.", ar: "احسب HMAC-SHA256 لذلك النص باستخدام سر التوقيع كمفتاح، بصيغة hex بأحرف صغيرة. ثم أضف `v1=` في البداية." } },
        { title: { en: "Compare", ar: "قارن" }, body: { en: "Compare with the header using a **constant-time** compare (not `==`). Equal ⇒ it is us and the body is untouched. Different ⇒ reject with `401`.", ar: "قارن مع الترويسة بمقارنة **ثابتة الزمن** (وليس `==`). متطابق ⇒ هو نحن والمحتوى سليم. مختلف ⇒ ارفض بـ `401`." } },
      ],
    },
    {
      kind: "code",
      lang: "js",
      code: `// Node.js
import { createHmac, timingSafeEqual } from "node:crypto";

// rawBody = the exact text we sent (a string/Buffer, NOT the parsed JSON)
function isFromYallahsell(rawBody, headers, signingSecret) {
  const ts = headers["x-yallahsell-timestamp"];
  const sig = headers["x-yallahsell-signature"];
  if (!ts || !sig) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false; // too old / replay
  const mine = Buffer.from("v1=" + createHmac("sha256", signingSecret).update(ts + "." + rawBody).digest("hex"));
  const theirs = Buffer.from(sig);
  return mine.length === theirs.length && timingSafeEqual(mine, theirs);
}`,
    },
    {
      kind: "code",
      lang: "python",
      code: `# Python
import hmac, hashlib, time

def is_from_yallahsell(raw_body: bytes, headers: dict, signing_secret: str) -> bool:
    ts = headers.get("X-Yallahsell-Timestamp")
    sig = headers.get("X-Yallahsell-Signature")
    if not ts or not sig:
        return False
    if abs(time.time() - float(ts)) > 300:      # too old / replay
        return False
    mine = "v1=" + hmac.new(
        signing_secret.encode(), ts.encode() + b"." + raw_body, hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(mine, sig)`,
    },
    {
      kind: "code",
      lang: "php",
      code: `<?php
// PHP
function isFromYallahsell(string $rawBody, array $headers, string $secret): bool {
    $ts  = $headers['X-Yallahsell-Timestamp'] ?? '';
    $sig = $headers['X-Yallahsell-Signature'] ?? '';
    if ($ts === '' || $sig === '') return false;
    if (abs(time() - (int)$ts) > 300) return false;          // too old / replay
    $mine = 'v1=' . hash_hmac('sha256', $ts . '.' . $rawBody, $secret);
    return hash_equals($mine, $sig);
}`,
    },
    {
      kind: "note",
      tone: "info",
      title: { en: "Test your code against this example", ar: "اختبر كودك بهذا المثال" },
      text: {
        en: "Secret `whsec_test_secret`, timestamp `1700000000`, body `{\"reference\":\"1048821\",\"status_to\":\"confirmed\"}` must give exactly `v1=c179226864bd951f510c2c64fca29d25b261dfffd1fec3e92117388b0241cff7`. (Skip the 5-minute age check while testing with this old timestamp.)",
        ar: "السر `whsec_test_secret` والطابع الزمني `1700000000` والمحتوى `{\"reference\":\"1048821\",\"status_to\":\"confirmed\"}` يجب أن يعطي بالضبط `v1=c179226864bd951f510c2c64fca29d25b261dfffd1fec3e92117388b0241cff7`. (تجاوز فحص عمر 5 دقائق عند الاختبار بهذا الطابع القديم.)",
      },
    },
    { kind: "h", level: 3, id: "two-directions", text: { en: "Two directions, two secrets — do not mix them up", ar: "اتجاهان وسران مختلفان — لا تخلط بينهما" } },
    {
      kind: "table",
      head: [
        { en: "", ar: "" },
        { en: "We call you (Products Feed, Order Status, tests)", ar: "نحن نتصل بك (تغذية المنتجات، حالة الطلب، الاختبارات)" },
        { en: "You call us (Insert Order webhook)", ar: "أنت تتصل بنا (webhook إدراج طلب)" },
      ],
      rows: [
        [
          { en: "**Who signs**", ar: "**من يوقّع**" },
          { en: "Us", ar: "نحن" },
          { en: "You", ar: "أنت" },
        ],
        [
          { en: "**Secret**", ar: "**السر**" },
          { en: "Your store's `whsec_…` (Settings tab)", ar: "`whsec_…` الخاص بمتجرك (تبويب الإعدادات)" },
          { en: "The integration's own signing secret (Insert Order tab)", ar: "سر التوقيع الخاص بالربط (تبويب إدراج طلب)" },
        ],
        [
          { en: "**Time header**", ar: "**ترويسة الوقت**" },
          { en: "`X-Yallahsell-Timestamp`", ar: "`X-Yallahsell-Timestamp`" },
          { en: "`X-Timestamp`", ar: "`X-Timestamp`" },
        ],
        [
          { en: "**Signature header**", ar: "**ترويسة التوقيع**" },
          { en: "`X-Yallahsell-Signature`", ar: "`X-Yallahsell-Signature`" },
          { en: "`X-Signature`", ar: "`X-Signature`" },
        ],
        [
          { en: "**Value format**", ar: "**شكل القيمة**" },
          { en: "`v1=` + 64 hex", ar: "`v1=` + 64 hex" },
          { en: "64 hex only — ==no `v1=`==", ar: "64 hex فقط — ==بدون `v1=`==" },
        ],
        [
          { en: "**Signed text**", ar: "**النص الموقّع**" },
          { en: "`timestamp.body`", ar: "`timestamp.body`" },
          { en: "`timestamp.body`", ar: "`timestamp.body`" },
        ],
        [
          { en: "**Time window**", ar: "**نافذة الوقت**" },
          { en: "You enforce 5 minutes", ar: "تطبّق أنت 5 دقائق" },
          { en: "We enforce 5 minutes", ar: "نطبّق نحن 5 دقائق" },
        ],
      ],
    },
    {
      kind: "note",
      tone: "warn",
      title: { en: "The usual reasons it does not match", ar: "الأسباب المعتادة لعدم التطابق" },
      text: {
        en: "Forgot the `v1=` prefix · signed the parsed/re-serialised JSON instead of the raw body · used the wrong secret (the **signing secret**, not your API key or credential header) · compared with `==` · server clock off by more than 5 minutes.",
        ar: "نسيان البادئة `v1=` · توقيع الـ JSON المحلَّل/المُعاد تحويله بدل المحتوى الخام · استخدام سر خاطئ (**سر التوقيع** وليس مفتاح الـ API أو ترويسة الاعتماد) · المقارنة بـ `==` · انحراف ساعة الخادم أكثر من 5 دقائق.",
      },
    },
    { kind: "h", level: 2, id: "testing", text: { en: "Test buttons", ar: "أزرار الاختبار" } },
    {
      kind: "p",
      text: {
        en: "Each tab has a **Send test request** button. To protect your server you can press it **once per minute** on each tab — after a click it shows a countdown. The result (success, HTTP status, time, and the first part of your server's answer) appears right under the button.",
        ar: "لكل تبويب زر **إرسال طلب تجريبي**. لحماية خادمك يمكنك الضغط عليه **مرة كل دقيقة** في كل تبويب — بعد الضغط يظهر عدّاد. تظهر النتيجة (النجاح، حالة HTTP، الوقت، وأول جزء من رد خادمك) أسفل الزر مباشرة.",
      },
    },
    {
      kind: "table",
      head: [
        { en: "If the test shows", ar: "إذا أظهر الاختبار" },
        { en: "Check", ar: "تحقق من" },
      ],
      rows: [
        [{ en: "`HTTP 401/403`", ar: "`HTTP 401/403`" }, { en: "Your credentials header is wrong.", ar: "ترويسة بيانات الاعتماد خاطئة." }],
        [{ en: "`HTTP 404`", ar: "`HTTP 404`" }, { en: "The endpoint path is wrong.", ar: "مسار نقطة الاتصال خاطئ." }],
        [{ en: "`timeout`", ar: "`timeout`" }, { en: "Your server is too slow or unreachable.", ar: "خادمك بطيء جدًا أو لا يمكن الوصول إليه." }],
        [{ en: "`https only`", ar: "`https only`" }, { en: "The Base URL must start with https://.", ar: "يجب أن يبدأ الرابط الأساسي بـ https://." }],
      ],
    },

    { kind: "h", level: 2, id: "words", text: { en: "Words and problems", ar: "كلمات ومشكلات" } },
    {
      kind: "table",
      head: [
        { en: "Word", ar: "الكلمة" },
        { en: "Meaning", ar: "المعنى" },
      ],
      rows: [
        [{ en: "API", ar: "API" }, { en: "A phone line between two computer systems.", ar: "خط هاتف بين نظامين حاسوبيين." }],
        [{ en: "Endpoint", ar: "نقطة الاتصال" }, { en: "One specific address on a server, e.g. /products.", ar: "عنوان محدد على خادم، مثل /products." }],
        [{ en: "Webhook", ar: "Webhook" }, { en: "A call made automatically when something happens.", ar: "اتصال يتم تلقائيًا عند حدوث شيء." }],
        [{ en: "Token", ar: "الرمز" }, { en: "A secret word in the URL that proves who is calling.", ar: "كلمة سرية في الرابط تثبت هوية المتصل." }],
        [{ en: "Header", ar: "الترويسة" }, { en: "A small label attached to a call, e.g. x-api-key.", ar: "وسم صغير مرفق بالاتصال، مثل x-api-key." }],
        [{ en: "Payload / body", ar: "الحمولة / المحتوى" }, { en: "The information inside a call, written as JSON.", ar: "المعلومات داخل الاتصال بصيغة JSON." }],
        [{ en: "Signature", ar: "التوقيع" }, { en: "A fingerprint proving the message was not faked or changed.", ar: "بصمة تثبت أن الرسالة لم تُزوَّر أو تُغيَّر." }],
        [{ en: "HTTP status", ar: "حالة HTTP" }, { en: "The answer code: 200 = OK, 4xx = your mistake, 5xx = server problem.", ar: "رمز الرد: 200 = سليم، 4xx = خطأ منك، 5xx = مشكلة خادم." }],
      ],
    },
    {
      kind: "note",
      tone: "info",
      title: { en: "Still stuck?", ar: "ما زلت عالقًا؟" },
      text: {
        en: "Open **Logs** at the top of the API Manager to see every call made with your key, or use the Swagger reference to try calls live. Quote the `traceId` from any error when contacting support.",
        ar: "افتح **السجلات** أعلى مدير الـ API لترى كل اتصال تم بمفتاحك، أو استخدم مرجع Swagger لتجربة الاتصالات مباشرة. اذكر `traceId` من أي خطأ عند التواصل مع الدعم.",
      },
    },
  ],
};

export default page;
