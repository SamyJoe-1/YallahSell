import { notFound } from "next/navigation";

/**
 * /phone-checker — DISABLED: answers 404 as if the route did not exist.
 * The test bench is kept in ./PhoneCheckerBench.tsx; to re-enable, render
 * `<PhoneCheckerBench />` here again (with `robots: noindex` metadata).
 */
export default function PhoneCheckerPage(): never {
  notFound();
}
