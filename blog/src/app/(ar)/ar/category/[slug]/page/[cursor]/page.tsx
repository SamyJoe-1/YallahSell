import { CategoryView, categoryMetadata } from "@/components/views/ListViews";

export const revalidate = 3600;
export function generateStaticParams() {
  return [];
}
type P = { params: Promise<{ slug: string; cursor: string }> };
export async function generateMetadata({ params }: P) {
  const p = await params;
  return categoryMetadata("ar", p.slug, p.cursor);
}
export default async function Page({ params }: P) {
  const p = await params;
  return <CategoryView locale="ar" slug={p.slug} cursor={p.cursor} />;
}
