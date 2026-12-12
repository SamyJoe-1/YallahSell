import type { Metadata } from "next";
import { Bare404 } from "@/components/shell/Bare404";

export const metadata: Metadata = { title: "Page not found" };

/**
 * Every 404 with no closer `not-found` (catalog URLs, a closed store). On a
 * merchant's own domain `/` is that merchant's home.
 */
export default function NotFound() {
  return <Bare404 home="/" title="الصفحة غير موجودة · Page not found" homeLabel="Home · الرئيسية" backLabel="Back · رجوع" />;
}
