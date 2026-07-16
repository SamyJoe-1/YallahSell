"use client";

import * as React from "react";
import { Icon, type IconName } from "./icons";

/**
 * Ambient dashboard backdrop — barely-visible dropshipping/profit icons
 * (analytics, calculator, pen & paper, clients, cart, coins…) drifting
 * slowly between random waypoints. Pure CSS animation (GPU transform only),
 * pointer-events none, stilled under prefers-reduced-motion.
 */
const AMBIENT: IconName[] = [
  "chartUp",
  "calculator",
  "penPaper",
  "customers",
  "cart",
  "coins",
  "target",
  "products",
  "delivery",
  "analytics",
  "wallet",
  "marketers",
];

interface FloatSpec {
  name: IconName;
  left: number; // %
  top: number; // %
  size: number;
  dur: number;
  delay: number;
  dx: number[]; // waypoint offsets, px
  dy: number[];
}

/** Deterministic PRNG so server & client render the same layout (no hydration diff). */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildSpecs(): FloatSpec[] {
  const rand = mulberry32(20260716);
  return AMBIENT.map((name, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    return {
      name,
      // jittered grid → spread out, never clumped
      left: col * 25 + 4 + rand() * 14,
      top: row * 30 + 6 + rand() * 16,
      size: 34 + Math.round(rand() * 42),
      dur: 46 + Math.round(rand() * 50),
      delay: -Math.round(rand() * 60),
      dx: Array.from({ length: 4 }, () => Math.round((rand() - 0.5) * 180)),
      dy: Array.from({ length: 4 }, () => Math.round((rand() - 0.5) * 160)),
    };
  });
}

const SPECS = buildSpecs();

export function FloatingBackground() {
  return (
    <div className="cs-float-layer" aria-hidden>
      {SPECS.map((s) => (
        <span
          key={s.name}
          className="cs-float-icon"
          style={
            {
              left: `${s.left}%`,
              top: `${s.top}%`,
              "--dur": `${s.dur}s`,
              "--delay": `${s.delay}s`,
              "--dx1": `${s.dx[0]}px`,
              "--dy1": `${s.dy[0]}px`,
              "--dx2": `${s.dx[1]}px`,
              "--dy2": `${s.dy[1]}px`,
              "--dx3": `${s.dx[2]}px`,
              "--dy3": `${s.dy[2]}px`,
              "--dx4": `${s.dx[3]}px`,
              "--dy4": `${s.dy[3]}px`,
            } as React.CSSProperties
          }
        >
          <Icon name={s.name} size={s.size} strokeWidth={1.4} />
        </span>
      ))}
    </div>
  );
}
