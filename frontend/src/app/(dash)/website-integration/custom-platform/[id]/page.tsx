import { redirect } from "next/navigation";

/** Merged into API Access — open the store's Manage page. */
export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<never> {
  const { id } = await params;
  redirect(`/website-integration/api-access/s${encodeURIComponent(id)}`);
}
