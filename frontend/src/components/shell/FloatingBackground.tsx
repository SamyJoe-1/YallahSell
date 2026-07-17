"use client";

import * as React from "react";
import { Icon, type IconName } from "./icons";

/**
 * Ambient dashboard backdrop — barely-visible dropshipping/profit icons
 * (analytics, calculator, pen & paper, clients, cart, coins…) drifting
 * between random waypoints. Pure CSS animation (GPU transform only),
 * pointer-events none, stilled under prefers-reduced-motion.
 *
 * The layout is randomized **per session, on the client** — every user sees a
 * different count, order, position and trajectory. It is generated after mount
 * (never during SSR) so there is no hydration mismatch; the layer is purely
 * decorative (aria-hidden), so rendering it client-only costs nothing.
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

// How many icons float at once — random within this inclusive range.
const MIN_ICONS = 8;
const MAX_ICONS = 12;

interface FloatSpec {
  key: string;
  name: IconName;
  left: number; // %
  top: number; // %
  size: number;
  dur: number;
  delay: number;
  dx: number[]; // waypoint offsets, px
  dy: number[];
}

/** Fisher–Yates shuffle (returns a new array). */
function shuffle<T>(arr: readonly T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function buildSpecs(): FloatSpec[] {
  const count =
    MIN_ICONS + Math.floor(Math.random() * (MAX_ICONS - MIN_ICONS + 1));
  const picked = shuffle(AMBIENT).slice(0, count);

  return picked.map((name, i) => ({
    key: `${name}-${i}`,
    name,
    // fully random position across the viewport (kept off the extreme edges)
    left: 2 + Math.random() * 90,
    top: 4 + Math.random() * 84,
    size: 30 + Math.round(Math.random() * 44),
    // faster than before — each icon a different speed within the range
    dur: 16 + Math.round(Math.random() * 20),
    delay: -Math.round(Math.random() * 24),
    // each icon gets its own random set of destinations
    dx: Array.from({ length: 4 }, () => Math.round((Math.random() - 0.5) * 220)),
    dy: Array.from({ length: 4 }, () => Math.round((Math.random() - 0.5) * 200)),
  }));
}

export function FloatingBackground() {
  // Empty on the server / first paint → random layout fills in after mount.
  const [specs, setSpecs] = React.useState<FloatSpec[]>([]);
  React.useEffect(() => {
    setSpecs(buildSpecs());
  }, []);

  return (
    <div className="cs-float-layer" aria-hidden>
      {specs.map((s) => (
        <span
          key={s.key}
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
