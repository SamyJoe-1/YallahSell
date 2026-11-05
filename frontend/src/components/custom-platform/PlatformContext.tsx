"use client";

import * as React from "react";
import type { CustomPlatform } from "@/lib/api/customPlatform";

interface Ctx {
  platform: CustomPlatform;
  reload: () => void;
}

const PlatformCtx = React.createContext<Ctx | null>(null);
export const PlatformProvider = PlatformCtx.Provider;

export function usePlatform(): Ctx {
  const c = React.useContext(PlatformCtx);
  if (!c) throw new Error("usePlatform outside <PlatformProvider>");
  return c;
}
