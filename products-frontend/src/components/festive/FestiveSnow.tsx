"use client";

import * as React from "react";
import { useFestiveMotion } from "./motion";

/** Its own chunk, fetched after `load`: snow must never delay the page itself. */
const SnowCanvas = React.lazy(() => import("./SnowCanvas"));

/**
 * Mounts the snowfall. Guest-facing pages only: never mount it in the dashboard,
 * people read tables all day in there.
 */
export function FestiveSnow({
  className,
}: {
  /** Stacking only, e.g. `z-[55]`. */
  className: string;
}) {
  const { moving } = useFestiveMotion();
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    let timer: number | undefined;
    const go = (): void => {
      timer = window.setTimeout(() => setReady(true), 300);
    };
    if (document.readyState === "complete") go();
    else window.addEventListener("load", go, { once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("load", go);
    };
  }, []);

  if (!ready || !moving) return null;
  return (
    <React.Suspense fallback={null}>
      <SnowCanvas className={className} />
    </React.Suspense>
  );
}
