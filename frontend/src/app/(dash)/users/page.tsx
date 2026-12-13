import { redirect } from "next/navigation";
import { UsersView } from "./UsersView";

/** All Users and the `?group=` views. Merchants and Operation have their own pages. */
export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ group?: string }>;
}) {
  const { group } = await searchParams;
  if (group === "merchants") redirect("/users/merchants");
  // Operation replaced the Finance view; old links land there.
  if (group === "finance" || group === "operation") redirect("/users/operation");
  return <UsersView />;
}
