import { notFound, redirect } from "next/navigation";

/**
 * The product form lives INSIDE the store hub now (My Store → Products). This
 * route only keeps old links and bookmarks working.
 */
export default async function EditProductRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  // CHAR(7), string everywhere — never Number(), which eats a leading zero.
  if (!/^\d{7}$/.test(id)) notFound();
  const sp = await searchParams;
  const merchant = typeof sp.merchant === "string" && /^\d+$/.test(sp.merchant) ? sp.merchant : null;
  const store = typeof sp.store === "string" && /^\d+$/.test(sp.store) ? `&store=${sp.store}` : "";
  redirect(merchant ? `/stores/${merchant}?tab=products&sub=${id}${store}` : `/my-store?tab=products&sub=${id}${store}`);
}
