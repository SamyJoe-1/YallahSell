import { redirect } from "next/navigation";
import { UsersView } from "./UsersView";

/** All Users and the `?group=` department views. Merchants has its own page. */
export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ group?: string }>;
}) {
  if ((await searchParams).group === "merchants") redirect("/users/merchants");
  return <UsersView />;
}
