interface Rocket {
  x: number;
  y: number;
  vy: number;
  targetY: number;
  at: number;
  color: string;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  fade: number;
  size: number;
  color: string;
}

const COLORS = ["#ffce6b", "#ffb642", "#fff4cc", "#5f94fb", "#ff5a6e"];

/** Horizontal position (0–1 of the screen), burst height (0–1) and launch time. */
const SHOW: Array<[number, number, number]> = [
  [0.14, 0.3, 1500],
  [0.86, 0.26, 1750],
  [0.24, 0.12, 2250],
  [0.77, 0.1, 2500],
  [0.08, 0.5, 3000],
  [0.92, 0.46, 3200],
];

/**
 * A short fireworks show over the whole viewport, mostly around the card, not
 * on top of it. Runs once, removes itself, and never takes a pointer event.
 */
export function runFireworks(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => undefined;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const { width, height } = canvas.getBoundingClientRect();
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.scale(dpr, dpr);

  const reach = Math.min(1.25, Math.max(0.6, Math.min(width, height) / 800));
  let rockets: Rocket[] = SHOW.map(([x, y, at], i) => ({
    x: x * width,
    y: height + 10,
    vy: -(height * (1 - y)) / 0.62,
    targetY: y * height,
    at,
    color: COLORS[i % COLORS.length],
  }));
  let sparks: Spark[] = [];

  const burst = (r: Rocket): void => {
    const count = width < 640 ? 46 : 80;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      // Two shells: an even outer ring and a loose inner one.
      const v = (i % 3 === 0 ? 70 + Math.random() * 90 : 210 + Math.random() * 60) * reach;
      sparks.push({
        x: r.x,
        y: r.y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 1,
        fade: 0.55 + Math.random() * 0.35,
        size: 1.4 + Math.random() * 1.4,
        color: i % 5 === 0 ? "#ffffff" : r.color,
      });
    }
  };

  let frame = 0;
  let last = performance.now();
  const started = last;
  const tick = (now: number): void => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const elapsed = now - started;
    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = "round";

    rockets = rockets.filter((r) => {
      if (elapsed < r.at) return true;
      r.y += r.vy * dt;
      if (r.y <= r.targetY) {
        burst(r);
        return false;
      }
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x, r.y + 26);
      ctx.stroke();
      return true;
    });

    sparks = sparks.filter((s) => {
      s.life -= s.fade * dt;
      if (s.life <= 0) return false;
      const drag = Math.pow(0.12, dt);
      s.vx *= drag;
      s.vy = s.vy * drag + 90 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      ctx.globalAlpha = Math.min(1, s.life * 1.5);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.size;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.045, s.y - s.vy * 0.045);
      ctx.stroke();
      return true;
    });

    if (rockets.length > 0 || sparks.length > 0) frame = requestAnimationFrame(tick);
    else ctx.clearRect(0, 0, width, height);
  };
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}
