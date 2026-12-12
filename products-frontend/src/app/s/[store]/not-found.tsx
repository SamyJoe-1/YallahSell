"use client";

import { Bare404 } from "@/components/shell/Bare404";
import { useStore } from "@/components/store/StoreClient";

/**
 * 404 inside a store: a bare screen whose buttons stay in THIS store. A client
 * component because `not-found` receives no params — the store comes from the
 * frame's context.
 */
const TEXT = {
  ar: { title: "الصفحة غير موجودة", homeLabel: "الرئيسية", backLabel: "رجوع" },
  en: { title: "Page not found", homeLabel: "Home", backLabel: "Back" },
};

export default function StoreNotFound() {
  const { base, locale } = useStore();
  return <Bare404 home={base || "/"} {...TEXT[locale]} />;
}
