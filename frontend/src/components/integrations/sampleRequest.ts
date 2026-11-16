import type { MappingLine } from "@/lib/api/integrations";

/**
 * A sample Custom-platform request built from the mapping CURRENTLY on screen.
 * Only mapped (non-empty) parameters are included, under the merchant's own names — exactly what
 * the webhook door expects. Pure functions: no network, no secrets.
 */
export interface MappingValue {
  fields: MappingLine[];
  products: MappingLine[];
  extras: MappingLine[];
}

const FIELD_SAMPLE: Record<string, string | number> = {
  Reference: "TEST-1001",
  Name: "Test Customer",
  Phone: "0501234567",
  City: "Riyadh",
  Address: "12 Example Street",
  "National Address": "RRRD2929",
  Note: "Call before arriving.",
  "COD Amount": 250,
  Store: "https://example.com",
  "Product Description": "Sample item",
  Area: "Olaya",
  "Payment Type": "cod",
  Weight: 1,
  Date: "2026-01-01T10:00:00Z",
};

const LINE_SAMPLE: Record<string, (sku: string) => string | number> = {
  SKU: (sku) => sku,
  Pieces: () => 2,
  Price: () => 100,
};

export function buildSampleBody(value: MappingValue, sampleSku?: string | null): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const l of value.fields) {
    const p = l.parameter.trim();
    if (p) body[p] = FIELD_SAMPLE[l.key] ?? "sample";
  }
  for (const l of value.extras) {
    const p = l.parameter.trim();
    if (p) body[p] = "sample";
  }
  const line: Record<string, unknown> = {};
  for (const l of value.products) {
    const p = l.parameter.trim();
    if (p) line[p] = (LINE_SAMPLE[l.key] ?? (() => "sample"))(sampleSku || "YOUR_SKU_CODE");
  }
  if (Object.keys(line).length) body.products = [line];
  return body;
}

export const prettyBody = (value: MappingValue, sampleSku?: string | null): string =>
  JSON.stringify(buildSampleBody(value, sampleSku), null, 2);

/**
 * A ready-to-run bash script. Replace the placeholder(s) at the top and run it as is:
 *   YOUR_TOKEN           — the `?t=` value of the webhook URL
 *   YOUR_SIGNING_SECRET  — only when a signing secret exists (then X-Timestamp / X-Signature are sent)
 * The body is signed byte-for-byte as sent.
 */
export function buildCurl(
  value: MappingValue,
  opts: { endpoint: string | null; signed: boolean; sampleSku?: string | null },
): string {
  const body = JSON.stringify(buildSampleBody(value, opts.sampleSku)).replace(/'/g, "'\\''");
  const url = opts.endpoint ?? "https://YOUR_HOST/api/webhook/custom/YOUR_INTEGRATION_ID";
  const lines = [`TOKEN='YOUR_TOKEN'`];
  if (opts.signed) lines.push(`SECRET='YOUR_SIGNING_SECRET'`);
  lines.push(`BODY='${body}'`);
  if (opts.signed) {
    lines.push(
      `TS=$(date +%s)`,
      `SIG=$(printf '%s.%s' "$TS" "$BODY" | openssl dgst -sha256 -hmac "$SECRET" | awk '{print $NF}')`,
    );
  }
  lines.push(`curl -X POST "${url}?t=$TOKEN" \\`, `  -H 'Content-Type: application/json' \\`);
  if (opts.signed) lines.push(`  -H "X-Timestamp: $TS" \\`, `  -H "X-Signature: $SIG" \\`);
  lines.push(`  -d "$BODY"`);
  return lines.join("\n");
}
