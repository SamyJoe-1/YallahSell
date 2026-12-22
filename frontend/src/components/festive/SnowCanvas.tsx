"use client";

import * as React from "react";
import { yearMoment } from "@/lib/festive";

interface Flake {
  x: number;
  y: number;
  size: number;
  /** 0 = far, 1 = near. Drives speed, sway, opacity and scroll parallax. */
  depth: number;
  phase: number;
  crystal: boolean;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

const SPARK_COLORS = ["#ffb642", "#ffdd94", "#5f94fb", "#ef4b5a", "#ffffff"];
const BURSTS = 9;

/** One sprite per shape and theme; frames then only cost a drawImage per flake. */
function makeSprite(color: string, crystal: boolean): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d");
  if (!g) return c;
  if (!crystal) {
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, color);
    grad.addColorStop(0.6, color);
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    return c;
  }
  g.strokeStyle = color;
  g.lineWidth = 2.6;
  g.lineCap = "round";
  g.translate(16, 16);
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -14);
    g.moveTo(-4, -12);
    g.lineTo(0, -8);
    g.lineTo(4, -12);
    g.stroke();
    g.rotate(Math.PI / 3);
  }
  return c;
}

/**
 * Snowfall over the page, plus fireworks once the new year has arrived.
 * Never takes a pointer event, never affects layout, stops while the tab is
 * hidden. With `durationMs` it stops refilling after that long and calls
 * `onDone` when the last flake has left the screen.
 */
export default function SnowCanvas({
  className,
  durationMs,
  onDone,
}: {
  className: string;
  durationMs?: number;
  onDone?: () => void;
}) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const doneRef = React.useRef(onDone);
  React.useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  React.useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const root = document.documentElement;

    let w = 0;
    let h = 0;
    let flakes: Flake[] = [];
    let sparks: Spark[] = [];
    let frame = 0;
    let last = 0;
    let elapsed = 0;
    let lastScroll = window.scrollY;
    let burstsLeft = yearMoment(new Date())?.kind === "arrived" ? BURSTS : 0;
    let nextBurst = 900;

    let dot: HTMLCanvasElement;
    let crystal: HTMLCanvasElement;
    const tint = (): void => {
      // White snow on a white page is invisible; light mode gets icy blue.
      const color = root.classList.contains("dark") ? "#ffffff" : "#8fb2f2";
      dot = makeSprite(color, false);
      crystal = makeSprite(color, true);
    };

    const spawn = (anywhere: boolean): Flake => {
      const depth = Math.random();
      const isCrystal = depth > 0.62 && Math.random() < 0.45;
      return {
        x: Math.random() * w,
        y: anywhere ? Math.random() * h : -20,
        size: isCrystal ? 10 + depth * 8 : 4 + depth * 6,
        depth,
        phase: Math.random() * Math.PI * 2,
        crystal: isCrystal,
      };
    };

    const resize = (): void => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(64, Math.max(15, (w * h) / 21000)));
      if (flakes.length > count) flakes.length = count;
      while (flakes.length < count) flakes.push(spawn(true));
    };

    const burst = (): void => {
      const x = w * (0.12 + Math.random() * 0.76);
      const y = h * (0.12 + Math.random() * 0.33);
      const color = SPARK_COLORS[Math.floor(Math.random() * SPARK_COLORS.length)];
      for (let i = 0; i < 44; i++) {
        const a = (i / 44) * Math.PI * 2;
        const v = 60 + Math.random() * 130;
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, color });
      }
    };

    const tick = (now: number): void => {
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      elapsed += dt * 1000;
      const scroll = window.scrollY;
      const lift = scroll - lastScroll;
      lastScroll = scroll;
      const wind = Math.sin(elapsed / 5200) * 16 + 6;
      const refill = durationMs === undefined || elapsed < durationMs;

      const fadeIn = Math.min(1, elapsed / 1500);

      ctx.clearRect(0, 0, w, h);
      flakes = flakes.filter((f) => {
        f.y += (30 + f.depth * 58) * dt - lift * f.depth * 0.3;
        f.x += (wind * (0.4 + f.depth) + Math.sin(elapsed / 1100 + f.phase) * 14) * dt;
        if (f.x > w + 20) f.x = -20;
        else if (f.x < -20) f.x = w + 20;
        if (f.y > h + 20) {
          if (!refill) return false;
          Object.assign(f, spawn(false));
        }
        ctx.globalAlpha = (0.5 + f.depth * 0.45) * fadeIn;
        if (f.crystal) {
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(f.phase + elapsed / 3000);
          ctx.drawImage(crystal, -f.size / 2, -f.size / 2, f.size, f.size);
          ctx.restore();
        } else {
          ctx.drawImage(dot, f.x - f.size / 2, f.y - f.size / 2, f.size, f.size);
        }
        return true;
      });

      if (burstsLeft > 0 && elapsed > nextBurst) {
        burst();
        burstsLeft -= 1;
        nextBurst = elapsed + 350 + Math.random() * 500;
      }
      sparks = sparks.filter((s) => {
        s.life -= dt / 1.5;
        if (s.life <= 0) return false;
        s.vx *= 1 - 1.3 * dt;
        s.vy = s.vy * (1 - 1.3 * dt) + 70 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        ctx.globalAlpha = s.life;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 1.2 + s.life * 1.3, 0, Math.PI * 2);
        ctx.fill();
        return true;
      });
      ctx.globalAlpha = 1;

      // `burstsLeft`: a short dashboard snowfall still finishes its fireworks.
      if (!refill && flakes.length === 0 && sparks.length === 0 && burstsLeft === 0) {
        doneRef.current?.();
        return;
      }
      frame = requestAnimationFrame(tick);
    };

    const start = (): void => {
      cancelAnimationFrame(frame);
      last = 0;
      lastScroll = window.scrollY;
      if (!document.hidden) frame = requestAnimationFrame(tick);
    };
    const celebrate = (): void => {
      burstsLeft = BURSTS;
      nextBurst = elapsed;
    };

    tint();
    resize();
    start();
    const themeWatch = new MutationObserver(tint);
    themeWatch.observe(root, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("resize", resize);
    window.addEventListener("fx:new-year", celebrate);
    document.addEventListener("visibilitychange", start);
    return () => {
      cancelAnimationFrame(frame);
      themeWatch.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("fx:new-year", celebrate);
      document.removeEventListener("visibilitychange", start);
    };
  }, [durationMs]);

  return <canvas ref={ref} aria-hidden className={`fx fx-snow ${className}`} />;
}
