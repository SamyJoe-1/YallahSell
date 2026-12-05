import { redirect } from "next/navigation";

/**
 * The product form lives INSIDE the store hub now (My Store → Products). This
 * route only keeps old links and bookmarks working.
 */
export default async function CreateProductRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const merchant = typeof sp.merchant === "string" && /^\d+$/.test(sp.merchant) ? sp.merchant : null;
  const store = typeof sp.store === "string" && /^\d+$/.test(sp.store) ? `&store=${sp.store}` : "";
  redirect(merchant ? `/stores/${merchant}?tab=products&sub=new${store}` : `/my-store?tab=products&sub=new${store}`);
}
