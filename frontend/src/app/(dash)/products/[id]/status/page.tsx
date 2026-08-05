"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { StatusPage } from "@/components/product/StatusPage";
import { ErrorState } from "@/components/feedback/ErrorState";

/** STATUS — the approval workflow, on its own tab rather than under a form. */
export default function ProductStatusRoute() {
  const params = useParams<{ id: string }>();
  const id = Number(params?.id);

  if (!Number.isInteger(id) || id <= 0) {
    return <ErrorState code={404} />;
  }
  return <StatusPage productId={id} />;
}
