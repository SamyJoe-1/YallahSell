import { CategoryView, categoryMetadata } from "@/components/views/ListViews";

export const revalidate = 3600;
export function generateStaticParams() {
  return [];
}
type P = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: P) {
  return categoryMetadata("ar", (await params).slug);
}
export default async function Page({ params }: P) {
  return <CategoryView locale="ar" slug={(await params).slug} />;
}
