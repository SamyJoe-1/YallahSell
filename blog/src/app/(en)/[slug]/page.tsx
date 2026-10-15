import { PostView, postMetadata } from "@/components/views/PostView";

export const revalidate = 3600;
export const dynamicParams = true;
/** Built on first request, then served static (ISR) until a write revalidates it. */
export function generateStaticParams() {
  return [];
}
type P = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: P) {
  return postMetadata("en", (await params).slug);
}
export default async function Page({ params }: P) {
  return <PostView locale="en" slug={(await params).slug} />;
}
