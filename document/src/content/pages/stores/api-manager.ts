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
X-Yallahsell-Signature: 9f2c…(hex)
X-Api-Key: <your credential from Settings>`,
    },
    {
      kind: "list",
      items: [
        { en: "**Daily push ON/OFF** — shown here, switched by our team (it only turns on after a successful test).", ar: "**الإرسال اليومي مفعّل/متوقف** — يظهر هنا ويبدّله فريقنا (لا يعمل إلا بعد اختبار ناجح)." },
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
    { kind: "h", level: 3, id: "verify", text: { en: "Check it really came from us", ar: "تحقق أنه جاء منا فعلًا" } },
    {
      kind: "code",
      lang: "js",
      code: `import { createHmac, timingSafeEqual } from "node:crypto";

// rawBody = the exact text we sent (before you parse it as JSON)
function isFromYallahsell(rawBody, headers, signingSecret) {
  const ts = headers["x-yallahsell-timestamp"];
  const sig = headers["x-yallahsell-signature"];
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false; // too old
  const mine = createHmac("sha256", signingSecret).update(ts + "." + rawBody).digest("hex");
  return timingSafeEqual(Buffer.from(mine), Buffer.from(sig));
}`,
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
