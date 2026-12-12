import { UsersView } from "../UsersView";

/** Merchants: same list actions as /users, its own columns. */
export default function MerchantsPage() {
  return <UsersView merchants />;
}
