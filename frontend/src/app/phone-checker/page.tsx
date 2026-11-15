import type { Metadata } from "next";
import { PhoneCheckerBench } from "./PhoneCheckerBench";

export const metadata: Metadata = {
  title: "Phone checker",
  // Internal test bench, not a landing page.
  robots: { index: false, follow: false },
};

export default function PhoneCheckerPage() {
  return <PhoneCheckerBench />;
}
