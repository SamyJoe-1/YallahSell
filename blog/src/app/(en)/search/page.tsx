import { SearchView, searchMetadata } from "@/components/views/ListViews";

export const metadata = searchMetadata("en");
type P = { searchParams: Promise<{ q?: string | string[] }> };
export default async function Page({ searchParams }: P) {
  const q = (await searchParams).q;
  return <SearchView locale="en" q={typeof q === "string" ? q : ""} />;
}
