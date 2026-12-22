"use client";

import * as React from "react";
import { readClientPref, writeClientPref } from "@/lib/client-prefs";

/**
 * Whether festive motion may run: the visitor has not paused it and the OS does
 * not ask for reduced motion. `html.fx-still` mirrors it for the CSS animations.
 */
const PREF = "cs-festive-motion";
const EVENT = "fx:motion";

function subscribe(onChange: () => void): () => void {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  window.addEventListener(EVENT, onChange);
  mq.addEventListener("change", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    mq.removeEventListener("change", onChange);
  };
}

function allowed(): boolean {
  return (
    readClientPref(PREF) !== "off" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function useFestiveMotion(): { moving: boolean; toggle: () => void } {
  const moving = React.useSyncExternalStore(subscribe, allowed, () => false);

  // Declared by every consumer, but always to the same value.
  React.useEffect(() => {
    document.documentElement.classList.toggle("fx-still", !allowed());
  }, [moving]);

  const toggle = React.useCallback(() => {
    writeClientPref(PREF, allowed() ? "off" : "on");
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return { moving, toggle };
}
