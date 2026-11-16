"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { notify } from "@/lib/notify";

/** Public merchant API (x-api-key): products + orders. */
const SWAGGER_URL = "https://api.yallahsell.com/docs";

/** A code block with a Copy button. */
function Code({ children, title }: { children: string; title?: string }) {
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(children);
      notify.success("Copied");
    } catch {
      notify.error("Could not copy — select the text and copy it manually.");
    }
  };
  return (
    <div className="my-3 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)]">
      <div className="flex items-center justify-between bg-[var(--surface-muted)] px-3 py-1.5 text-xs">
        <span className="font-medium text-[var(--text-body)]">{title ?? "Example"}</span>
        <button
          type="button"
          onClick={() => void copy()}
          className="rounded border border-[var(--border)] px-2 py-0.5 text-[11px] hover:bg-[var(--surface)]"
        >
          Copy
        </button>
      </div>
      <pre className="max-h-72 overflow-auto bg-[#0b1220] p-3 text-xs leading-relaxed text-[#d6e2ff]" dir="ltr">
        <code>{children}</code>
      </pre>
    </div>
  );
}

const TONES = {
  info: "border-primary-500 bg-primary-500/10",
  tip: "border-success bg-success/10",
  warn: "border-warning bg-warning/10",
  danger: "border-danger bg-danger/10",
} as const;

function Note({ tone, title, children }: { tone: keyof typeof TONES; title: string; children: React.ReactNode }) {
  return (
    <div className={`my-3 rounded-[var(--radius-md)] border-s-4 p-3 text-sm ${TONES[tone]}`}>
      <div className="mb-1 font-semibold">{title}</div>
      <div className="space-y-1">{children}</div>
    </div>
  );
}

const K = ({ children }: { children: React.ReactNode }) => (
  <code className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-[0.85em] font-semibold text-primary-500" dir="ltr">
    {children}
  </code>
);

function Section({ id, emoji, title, tint, children }: { id: string; emoji: string; title: string; tint: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mb-8 scroll-mt-4">
      <h2 className={`mb-3 flex items-center gap-2 rounded-[var(--radius-md)] px-3 py-2 text-lg font-bold ${tint}`}>
        <span aria-hidden>{emoji}</span> {title}
      </h2>
      <div className="space-y-2 text-sm leading-7 text-[var(--text-body)]">{children}</div>
    </section>
  );
}

const TOC: Array<[string, string]> = [
  ["big-picture", "1. The big picture"],
  ["settings", "2. Settings tab"],
  ["api-key", "3. Your API key"],
  ["feed", "4. Products Feed"],
  ["insert", "5. Insert Order"],
  ["status", "6. Order Status"],
  ["testing", "7. Test buttons"],
  ["help", "8. Words & problems"],
];

const jump = (id: string): void => {
  document.getElementById(`doc-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
};

/**
 * Documentation pop-up for the API Manager. Written for someone who has never touched an API.
 * Scrolls INSIDE the pop-up (the page behind is locked by Modal), never the page.
 */
export function DocumentationDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} size="xl" title="API Manager — Documentation" description="Everything explained step by step, no experience needed.">
      <div className="max-h-[70vh] overflow-y-auto overscroll-contain pe-2">
        <a
          href={SWAGGER_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mb-4 flex items-center justify-between gap-3 rounded-[var(--radius-md)] bg-gradient-to-r from-primary-500 to-accent px-4 py-3 text-sm font-semibold text-white shadow hover:opacity-95"
        >
          <span>📘 Open the full API reference (Swagger) — every endpoint, try it live</span>
          <span aria-hidden>↗</span>
        </a>

        <nav className="mb-6 flex flex-wrap gap-2" aria-label="Documentation sections">
          {TOC.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => jump(id)}
              className="rounded-full border border-[var(--border)] px-3 py-1 text-xs hover:bg-[var(--surface-muted)]"
            >
              {label}
            </button>
          ))}
        </nav>

        <div id="doc-big-picture">
          <Section id="big-picture" emoji="🌍" title="1. The big picture" tint="bg-primary-500/15">
            <p>
              Imagine our platform and <b>your own website or software</b> are two shops across the street from each other. They need to
              talk. An <b>API</b> is simply the <i>phone line</i> between them. This page manages <b>four phone lines</b>:
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-[var(--radius-md)] bg-primary-500/10 p-3">
                <b>🔑 API key (Settings)</b>
                <br />
                <b>You call us.</b> Your key is the password that lets your software ask <i>us</i> for products and orders.
              </div>
              <div className="rounded-[var(--radius-md)] bg-success/10 p-3">
                <b>📦 Products Feed</b>
                <br />
                <b>We call you.</b> Every day we send your system all our drop-shipping products.
              </div>
              <div className="rounded-[var(--radius-md)] bg-warning/10 p-3">
                <b>🛒 Insert Order</b>
                <br />
                <b>You call us.</b> Your website sends us a new customer order, and we create it automatically.
              </div>
              <div className="rounded-[var(--radius-md)] bg-danger/10 p-3">
                <b>🔔 Order Status</b>
                <br />
                <b>We call you.</b> Whenever one of your orders changes status, we tell your system.
              </div>
            </div>
            <Note tone="tip" title="Two words you will see everywhere">
              <p>
                <b>Request</b> = one phone call (a message sent). <b>Payload</b> = the information inside that message, written as{" "}
                <K>JSON</K> — plain text in curly braces such as <K>{`{ "name": "Ahmed" }`}</K>.
              </p>
            </Note>
          </Section>
        </div>

        <div id="doc-settings">
          <Section id="settings" emoji="⚙️" title="2. Settings tab" tint="bg-accent/15">
            <p>This is where you tell us <b>who you are</b> and <b>where your system lives</b>.</p>
            <ul className="list-disc ps-6">
              <li><b>Store name</b> — any name you like, only for you to recognise it.</li>
              <li>
                <b>Base URL</b> — the address of <i>your</i> server, always starting with <K>https://</K>, for example{" "}
                <K>https://api.myshop.com</K>. We add the rest (like <K>/products</K>) on the other tabs.
              </li>
              <li>
                <b>Credentials (headers)</b> — if your server asks for a password, add it here as a <i>name</i> and a <i>value</i>, for
                example name <K>X-Api-Key</K> and value <K>my-secret-123</K>. We attach it to every call we make to you. Values are stored
                encrypted and shown masked.
              </li>
              <li>
                <b>Signing secret</b> — a private code that proves a call really came from us (explained in section 6). Press{" "}
                <b>Show</b> to read it.
              </li>
            </ul>
            <Note tone="info" title="One store per merchant">
              <p>You can have exactly <b>one</b> store here. You fill the form once, and afterwards you can only edit it.</p>
            </Note>
            <Note tone="warn" title="Delete store">
              <p>Deleting the store stops the daily product push and the order-status calls immediately.</p>
            </Note>
          </Section>
        </div>

        <div id="doc-api-key">
          <Section id="api-key" emoji="🔑" title="3. Your API key (you call us)" tint="bg-primary-500/15">
            <p>
              The key is a long secret that starts with <K>ysk_</K>. Put it in a header called <K>x-api-key</K> on every call. Our public
              API lives at <K>https://api.yallahsell.com</K>.
            </p>
            <Code title="Ask for products (cURL)">{`curl "https://api.yallahsell.com/v1/products" \\
  -H "x-api-key: ysk_YOUR_KEY_HERE"`}</Code>
            <Code title="Look up orders by your own reference (cURL)">{`curl -X POST "https://api.yallahsell.com/v1/orders/bulk/find" \\
  -H "x-api-key: ysk_YOUR_KEY_HERE" \\
  -H "Content-Type: application/json" \\
  -d '{ "by": "reference", "values": ["ORD-10254", "ORD-10255"] }'`}</Code>
            <Code title="Send many orders at once (cURL) — needs “Bulk orders API” allowed">{`curl -X POST "https://api.yallahsell.com/v1/orders/bulk/import" \\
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
  }'`}</Code>
            <ul className="list-disc ps-6">
              <li><b>Calls this hour</b> — you get a limited number of calls per hour (20 unless we raise it). Go over and the key is paused for a while.</li>
              <li><b>Catalogue API / Bulk orders API</b> — extra powers that our team switches on for you.</li>
              <li><b>Regenerate</b> — creates a brand-new key. The old key dies <i>immediately</i>. The new one is shown <b>only once</b> — copy it.</li>
              <li><b>Delete key</b> — you lose API access at once, and only our team can issue a new key.</li>
            </ul>
            <Note tone="danger" title="Never share your key">
              <p>Use it only from your server, never inside a public web page or mobile app. If it leaks, press <b>Regenerate</b>.</p>
            </Note>
            <Note tone="info" title="Common answers you may get back">
              <p><K>401</K> wrong/missing key · <K>403</K> that power is not switched on · <K>429</K> too many calls this hour · <K>422</K> something in your data is wrong (the message tells you what).</p>
            </Note>
          </Section>
        </div>

        <div id="doc-feed">
          <Section id="feed" emoji="📦" title="4. Products Feed (we call you)" tint="bg-success/15">
            <p>
              Once a day, at <b>06:00 Cairo time</b>, we send <b>all our drop-shipping products</b> to your server — in batches of up to{" "}
              <b>50 products per call</b> — so your shop can stay up to date without you doing anything.
            </p>
            <p>
              We call: <K>POST</K> (or PUT/PATCH) to <K>Base URL + endpoint</K>, with your credentials headers and our signature headers.
              Your server must answer with a <K>2xx</K> status (like <K>200</K>) to say “got it”.
            </p>
            <Code title="What we send (example body — field names depend on your mapping)">{`{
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
}`}</Code>
            <Code title="Headers on every call we make to you">{`Content-Type: application/json
X-Yallahsell-Timestamp: 1763100000
X-Yallahsell-Signature: 9f2c…(hex)
X-Api-Key: <your credential from Settings>`}</Code>
            <ul className="list-disc ps-6">
              <li><b>Daily push ON/OFF</b> — shown here, switched by our team (it only turns on after a successful test).</li>
              <li><b>Send test request</b> — sends a small sample to your endpoint right now so you can check it works.</li>
            </ul>
          </Section>
        </div>

        <div id="doc-insert">
          <Section id="insert" emoji="🛒" title="5. Insert Order (you call us)" tint="bg-warning/20">
            <p>
              This is how your website drops a customer order <i>into our system</i>. It works with a <b>Custom integration</b> (create one in
              Stores → Integrations). Each integration has its own <b>webhook URL</b> and a secret <b>token</b>.
            </p>
            <ol className="list-decimal ps-6">
              <li>Pick your integration with the small buttons at the top of the tab (you may have several).</li>
              <li>Type or paste the <b>token</b>. We never store it in readable form — forgot it? Press <b>Regenerate</b>; the old one stops working.</li>
              <li>If signing is on, also type the <b>signing secret</b> (or <b>Generate</b> one).</li>
              <li>Fill the small form — the <b>cURL</b> box updates live (it already contains your <b>real</b> webhook address — copy it from there). Press <b>Send test order</b>.</li>
            </ol>
            <Code title="The call your website makes (cURL, unsigned)">{`curl -X POST "https://YOUR_WEBHOOK_HOST/webhook/custom/INTEGRATION_ID?t=YOUR_TOKEN" \\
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
  }'`}</Code>
            <Note tone="info" title="Your names, our meaning">
              <p>
                The <b>Payload</b> section at the bottom lets you choose what <i>your</i> system calls each field (the left side is ours, the
                right side is yours). Need something extra, like a coupon code? Add it as an <b>extra field</b> — we keep it with the order.
                Press <b>Save payload</b> to apply.
              </p>
            </Note>
            <h3 className="mt-4 font-semibold">Signed requests (extra safe)</h3>
            <p>
              If a signing secret exists, each call must carry the time and a signature: <K>HMAC-SHA256</K> of{" "}
              <K>timestamp + &quot;.&quot; + body</K>, written in hex. Calls older than 5 minutes are refused.
            </p>
            <Code title="Signed call (bash)">{`TOKEN='YOUR_TOKEN'
SECRET='YOUR_SIGNING_SECRET'
BODY='{"order_no":"ORD-10254","customer":"Ahmed Ali","mobile":"0501234567","city":"Riyadh","address":"King Fahd Rd","national_address":"RRRD2929","note":"Call before arriving.","total":250,"products":[{"code":"SA-SC-177","qty":2,"price":100}]}'
TS=$(date +%s)
SIG=$(printf '%s.%s' "$TS" "$BODY" | openssl dgst -sha256 -hmac "$SECRET" | awk '{print $NF}')
curl -X POST "https://YOUR_WEBHOOK_HOST/webhook/custom/INTEGRATION_ID?t=$TOKEN" \\
  -H 'Content-Type: application/json' \\
  -H "X-Timestamp: $TS" \\
  -H "X-Signature: $SIG" \\
  -d "$BODY"`}</Code>
            <Note tone="tip" title="What happens next">
              <p>
                We answer <K>200</K> straight away (“received”), then build the order in the background — the same way as an order typed in the
                dashboard. Send the same order number twice and the second one is ignored, so retrying is safe.
              </p>
            </Note>
            <Note tone="warn" title="A test order is a real order">
              <p>
                <b>Send test order</b> really creates an order in your account. Keep the <K>TEST-</K> start of the reference so you can find it
                and cancel it. Only our team can <b>disable</b> an integration; you can still see its status.
              </p>
            </Note>
          </Section>
        </div>

        <div id="doc-status">
          <Section id="status" emoji="🔔" title="6. Order Status (we call you)" tint="bg-danger/15">
            <p>
              Every time <b>any of your orders changes status</b> (for example <K>pending</K> → <K>confirmed</K>), we send <b>one call</b> to
              your endpoint. Same four fields every time — nothing to set up per status.
            </p>
            <Code title="Body we send">{`{
  "reference": "1048821",
  "ext_reference": "ORD-10254",
  "status_from": "pending",
  "status_to": "confirmed"
}`}</Code>
            <ul className="list-disc ps-6">
              <li><K>reference</K> — our order number.</li>
              <li><K>ext_reference</K> — <i>your</i> order number (empty if the order has none).</li>
              <li><K>status_from</K> / <K>status_to</K> — the old and new status.</li>
            </ul>
            <p>
              Answer with a <K>2xx</K> status. If you answer anything else (or your server is down) we try again after 1 min, 5 min, 30 min, 2 h,
              6 h, 12 h and 24 h. After 8 failed tries the call is marked <b>failed for good</b> (you will see the count on the tab).
            </p>
            <h3 className="mt-4 font-semibold">Check it really came from us</h3>
            <Code title="Node.js example">{`import { createHmac, timingSafeEqual } from "node:crypto";

// rawBody = the exact text we sent (before you parse it as JSON)
function isFromYallahsell(rawBody, headers, signingSecret) {
  const ts = headers["x-yallahsell-timestamp"];
  const sig = headers["x-yallahsell-signature"];
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false; // too old
  const mine = createHmac("sha256", signingSecret).update(ts + "." + rawBody).digest("hex");
  return timingSafeEqual(Buffer.from(mine), Buffer.from(sig));
}`}</Code>
            <Note tone="info" title="Webhook ON / OFF">
              <p>You can see if it is on. Our team switches it on, and only after a successful test with the current settings.</p>
            </Note>
          </Section>
        </div>

        <div id="doc-testing">
          <Section id="testing" emoji="🧪" title="7. Test buttons" tint="bg-primary-500/15">
            <p>
              Each tab has a <b>Send test request</b> button. To protect your server, you can press it <b>once per minute</b> on each tab — after
              a click it shows a countdown. The result (success, HTTP status, time, and the first part of your server&apos;s answer) appears right
              under the button.
            </p>
            <Note tone="tip" title="Test failed? Read the message">
              <p>
                <K>HTTP 401/403</K> → your credentials header is wrong · <K>HTTP 404</K> → the endpoint path is wrong · <K>timeout</K> → your
                server is too slow or unreachable · <K>https only</K> → the Base URL must start with https://.
              </p>
            </Note>
          </Section>
        </div>

        <div id="doc-help">
          <Section id="help" emoji="📖" title="8. Words & problems" tint="bg-accent/15">
            <dl className="grid gap-2 sm:grid-cols-2">
              {[
                ["API", "A phone line between two computer systems."],
                ["Endpoint", "One specific address on a server, e.g. /products."],
                ["Webhook", "A call made automatically when something happens."],
                ["Token", "A secret word in the URL that proves who is calling."],
                ["Header", "A small label attached to a call, e.g. x-api-key."],
                ["Payload / body", "The information inside a call, written as JSON."],
                ["Signature", "A fingerprint proving the message was not faked or changed."],
                ["HTTP status", "The answer code: 200 = OK, 4xx = your mistake, 5xx = server problem."],
              ].map(([k, v]) => (
                <div key={k} className="rounded-[var(--radius-md)] border border-[var(--border)] p-2">
                  <dt className="font-semibold text-primary-500">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <Note tone="info" title="Still stuck?">
              <p>Open <b>Logs</b> at the top to see every call made with your key, or use the Swagger reference above to try calls live. Quote the <K>traceId</K> from any error when contacting support.</p>
            </Note>
          </Section>
        </div>
      </div>
    </Modal>
  );
}
