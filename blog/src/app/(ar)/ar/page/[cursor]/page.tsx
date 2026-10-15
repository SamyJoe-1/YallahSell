import { PagedView, pagedMetadata } from "@/components/views/ListViews";

export const revalidate = 3600;
export function generateStaticParams() {
  return [];
}
type P = { params: Promise<{ cursor: string }> };
export async function generateMetadata({ params }: P) {
  return pagedMetadata("ar", (await params).cursor);
}
export default async function Page({ params }: P) {
  return <PagedView locale="ar" cursor={(await params).cursor} />;
}
