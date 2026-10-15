import { ogImage } from "@/lib/og";

export const revalidate = 86400;
// Rendered on first request, then cached (ISR) like the pages.
export function generateStaticParams() {
  return [];
}
/** 1200×630 share card for one post (referenced by og:image / twitter:image). */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  return ogImage("en", decodeURIComponent((await params).slug));
}
