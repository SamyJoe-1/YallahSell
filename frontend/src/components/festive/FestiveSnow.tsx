"use client";

import * as React from "react";
import { useFestiveMotion } from "./motion";

/** Its own chunk, fetched after `load`: snow must never delay the page itself. */
const SnowCanvas = React.lazy(() => import("./SnowCanvas"));

const SESSION_KEY = "fx-snowed";

/**
 * Mounts the snowfall. `entrance` is the workspace version: a short flurry once
 * per browser session, then nothing — people read tables all day in there.
 */
export function FestiveSnow({
  className,
  entrance = false,
}: {
  /** Stacking only, e.g. `z-[55]`. */
  className: string;
  entrance?: boolean;
}) {
  const { moving } = useFestiveMotion();
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    if (entrance) {
      try {
        if (sessionStorage.getItem(SESSION_KEY)) return;
      } catch {
        /* storage blocked: it simply snows on each load */
      }
    }
    let timer: number | undefined;
    const go = (): void => {
      timer = window.setTimeout(() => {
        setReady(true);
        try {
          if (entrance) sessionStorage.setItem(SESSION_KEY, "1");
        } catch {
          /* same as above */
        }
      }, 300);
    };
    if (document.readyState === "complete") go();
    else window.addEventListener("load", go, { once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("load", go);
    };
  }, [entrance]);

  if (!ready || !moving) return null;
  return (
    <React.Suspense fallback={null}>
      <SnowCanvas
        className={className}
        durationMs={entrance ? 9000 : undefined}
        onDone={() => setReady(false)}
      />
    </React.Suspense>
  );
}
