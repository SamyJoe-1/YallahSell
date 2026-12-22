import type { Metadata } from "next";
import { ErrorState } from "@/components/feedback/ErrorState";
import { FestiveSnow } from "@/components/festive/FestiveSnow";
import { FESTIVE } from "@/lib/festive";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <>
      <ErrorState code={404} />
      {FESTIVE && <FestiveSnow className="z-[55]" />}
    </>
  );
}
