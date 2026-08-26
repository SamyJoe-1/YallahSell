import { permanentRedirect } from "next/navigation";

/** B2B sales folded into `/dashboard/yallacare`. */
export default function B2bSalesPage() {
  permanentRedirect("/dashboard/yallacare");
}
