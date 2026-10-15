import { SearchView, searchMetadata } from "@/components/views/ListViews";

export const metadata = searchMetadata("ar");
type P = { searchParams: Promise<{ q?: string | string[] }> };
export default async function Page({ searchParams }: P) {
  const q = (await searchParams).q;
  return <SearchView locale="ar" q={typeof q === "string" ? q : ""} />;
}
