import type { Metadata } from "next";
import { ErrorState } from "@/components/feedback/ErrorState";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return <ErrorState code={404} />;
}
