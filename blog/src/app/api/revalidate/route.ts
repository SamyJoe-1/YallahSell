import { timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";

/**
 * Called by the backend's BlogPublisherService after every blog write — never
 * by a browser. Bearer secret compared in constant time. Marks the tags stale:
 * the next visitor gets the existing page while Next regenerates it once
 * (deduped), so a publish never causes a stampede on the API.
 */
export async function POST(req: Request) {
  const secret = process.env.BLOG_REVALIDATE_SECRET ?? "";
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (!secret || got.length !== secret.length || !timingSafeEqual(Buffer.from(got), Buffer.from(secret))) {
    return new Response("Unauthorized", { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as { tags?: unknown };
  const tags = Array.isArray(body.tags)
    ? body.tags.filter((t): t is string => typeof t === "string" && /^[a-z0-9-]{1,80}$/.test(t)).slice(0, 100)
    : [];
  for (const tag of tags) revalidateTag(tag, "max");
  return Response.json({ revalidated: tags });
}
