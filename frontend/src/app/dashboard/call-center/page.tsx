import { permanentRedirect } from "next/navigation";

/** Call center folded into `/dashboard/yallacare`. */
export default function CallCenterPage() {
  permanentRedirect("/dashboard/yallacare");
}
