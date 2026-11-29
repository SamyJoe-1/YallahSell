import { NextResponse } from "next/server";

/**
 * Public shipment-tracking proxy for the hidden /track page.
 *
 * Reads OUR OWN backend (`QsPublicTrackController`, `/public/track`), never
 * QS directly — the backend already stores every QS status event it has seen
 * (webhook + 6-hourly sync + dashboard Refresh), so this just serves that. The
 * tracking number is validated against a strict whitelist before it is placed
 * in the upstream URL. Errors are generic — upstream detail never reaches the
 * visitor.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TN = /^[A-Za-z0-9_-]{4,40}$/;

// Same env var the GraphQL client uses server-side (see lib/site.ts), so this
// route follows the API container wherever that one points, with no second
// env var to keep in sync.
const apiBase = (): string => {
  const graphql = process.env.INTERNAL_GRAPHQL_URL ?? "http://127.0.0.1:4000/graphql";
  return graphql.replace(/\/graphql\/?$/, "");
};

export async function GET(req: Request): Promise<NextResponse> {
  const tn = (new URL(req.url).searchParams.get("tracking_number") ?? "").trim();
  if (!TN.test(tn)) {
    return NextResponse.json({ error: "Enter a valid tracking number." }, { status: 400 });
  }
  try {
    const res = await fetch(`${apiBase()}/public/track?awb=${encodeURIComponent(tn)}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error(`[track] backend HTTP ${res.status} for ${tn}`);
      throw new Error(`backend ${res.status}`);
    }
    const body = (await res.json()) as {
      error?: string;
      awb?: string;
      events?: { status: string; at: string; reason: string | null; proofUrl: string | null }[];
    };
    if (body.error || !body.awb || !body.events?.length) {
      return NextResponse.json({ error: body.error || "Shipment not found." }, { status: 404 });
    }
    return NextResponse.json(
      { awb: body.awb, events: body.events },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { error: "Tracking is unavailable right now. Please try again later." },
      { status: 502 },
    );
  }
}
