/**
 * DEV ONLY — renders placeholder banner creatives for every ad placement, at
 * the exact IAB sizes the layout reserves (2× for crisp screens), into
 * backend/storage/uploads/blog/. Each carries a small "DEMO AD" tag so none of
 * them can be mistaken for a real campaign.
 *
 *   node blog/scripts/demo-ads.mjs
 *   BLOG_SEED_API=http://127.0.0.1:4000 node backend/scripts/blog-seed-demo.mjs --ads-only
 */
import sharp from "sharp";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = path.join(ROOT, "backend", "storage", "uploads", "blog");
const SCALE = 2;

const THEMES = {
  blue: ["#1d4fd6", "#2563ff", "#5f94fb"],
  green: ["#0f5132", "#0f766e", "#34d399"],
  orange: ["#9a3412", "#ea580c", "#fbbf24"],
  violet: ["#4c1d95", "#7c3aed", "#f472b6"],
};

/** slot → [desktop size, mobile size | null, theme, headline lines, sub, cta] */
export const SLOTS = {
  home_top: [[728, 90], [320, 100], "blue", ["Sell online with zero stock"], "COD · Fulfilment · Call center", "Start free"],
  home_infeed: [[300, 250], [300, 250], "green", ["Your products,", "delivered & paid", "at the door"], "Cash on delivery across KSA, UAE, EG", "Join YallahSell"],
  home_sidebar: [[300, 600], null, "violet", ["Launch your", "COD store", "this week"], "Sourcing, packing, delivery and a call center that confirms every order.", "Create account"],
  post_top: [[728, 90], [320, 100], "orange", ["Confirm more COD orders"], "Arabic call-center agents, on demand", "Learn more"],
  post_incontent_1: [[336, 280], [300, 250], "blue", ["Turn orders", "into cash"], "Fulfilment built for cash on delivery", "See how"],
  post_incontent_2: [[336, 280], [300, 250], "green", ["Winning products,", "ready to ship"], "Browse the live sourcing catalog", "Open catalog"],
  post_sidebar: [[300, 600], null, "blue", ["Dropshipping", "without the", "headaches"], "We stock it, pack it, ship it and collect the cash.", "Get started"],
  post_bottom: [[728, 90], [300, 250], "violet", ["Ready to start selling?"], "Free account · No stock · COD", "Join now"],
  category_top: [[728, 90], [320, 100], "green", ["Scale your COD store"], "Fulfilment + call center in one platform", "Start free"],
  mobile_anchor: [null, [320, 50], "orange", ["Sell with zero stock"], "", "Join free"],
};

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

function banner(w, h, theme, lines, sub, cta) {
  const [a, b, c] = THEMES[theme];
  const ratio = w / h;
  const defs = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".6" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>
    <pattern id="d" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="#fff" opacity=".16"/></pattern></defs>
    <rect width="${w}" height="${h}" fill="url(#g)"/><rect width="${w}" height="${h}" fill="url(#d)"/>`;
  const font = `font-family="Arial, Helvetica, sans-serif"`;
  // `maxW` shrinks the font until the string fits — no clipped headlines.
  const T = (x, y, size, txt, o = {}) => {
    if (o.maxW) size = Math.min(size, o.maxW / (txt.length * (o.w >= 700 ? 0.6 : 0.52)));
    return `<text x="${x}" y="${y}" ${font} font-size="${size}" font-weight="${o.w ?? 400}" fill="${o.fill ?? "#fff"}" opacity="${o.op ?? 1}" ${o.anchor ? `text-anchor="${o.anchor}"` : ""}>${esc(txt)}</text>`;
  };
  const parcel = (x, y, s) => `<g transform="translate(${x} ${y})"><polygon points="0,${s * 0.3} ${s * 0.5},0 ${s},${s * 0.3} ${s * 0.5},${s * 0.6}" fill="#f6c981"/><polygon points="0,${s * 0.3} ${s * 0.5},${s * 0.6} ${s * 0.5},${s * 1.15} 0,${s * 0.85}" fill="#e0a550"/><polygon points="${s},${s * 0.3} ${s * 0.5},${s * 0.6} ${s * 0.5},${s * 1.15} ${s},${s * 0.85}" fill="#c4863c"/></g>`;
  const btn = (x, y, bw, bh, txt) => `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="${bh / 2}" fill="#ffb642"/>${T(x + bw / 2, y + bh * 0.66, bh * 0.46, txt, { w: 700, fill: "#2a1a00", anchor: "middle" })}`;
  const demo = T(w - 5, h - 5, 7, "DEMO AD", { anchor: "end", op: 0.5, w: 700 });
  let body = "";

  if (ratio >= 4) {
    // 728×90, 320×50
    const s = h * 0.46;
    body += parcel(h * 0.28, h * 0.16, s);
    const x = h * 1.15;
    const bwAll = Math.min(w * 0.22, h * 2.4);
    if (sub) {
      body += T(x, h * 0.46, h * 0.27, lines[0], { w: 800, maxW: w - x - bwAll - h * 0.4 }) + T(x, h * 0.76, h * 0.17, sub, { op: 0.88, maxW: w - x - bwAll - h * 0.4 });
    } else {
      body += T(x, h * 0.64, h * 0.3, lines[0], { w: 800, maxW: w - x - bwAll - h * 0.4 });
    }
    const bw = Math.min(w * 0.22, h * 2.4);
    body += btn(w - bw - h * 0.3, h * 0.25, bw, h * 0.5, cta);
  } else if (ratio >= 2.5) {
    // 320×100
    body += parcel(h * 0.12, h * 0.2, h * 0.5);
    const x = h * 0.88;
    body += T(x, h * 0.34, h * 0.2, lines[0], { w: 800, maxW: w - x - 10 }) + T(x, h * 0.55, h * 0.13, sub, { op: 0.88, maxW: w - x - 10 });
    body += btn(x, h * 0.66, w * 0.34, h * 0.24, cta);
  } else if (ratio > 0.8) {
    // 300×250, 336×280
    body += parcel(w * 0.08, h * 0.08, w * 0.2);
    lines.forEach((l, i) => (body += T(w * 0.08, h * (0.5 + i * 0.12), h * 0.105, l, { w: 800, maxW: w * 0.84 })));
    body += T(w * 0.08, h * (0.5 + lines.length * 0.12 + 0.03), h * 0.056, sub.slice(0, 40), { op: 0.88, maxW: w * 0.84 });
    body += btn(w * 0.08, h * 0.82, w * 0.84, h * 0.12, cta);
  } else {
    // 300×600
    body += parcel(w * 0.1, h * 0.07, w * 0.4);
    lines.forEach((l, i) => (body += T(w * 0.1, h * (0.4 + i * 0.07), h * 0.058, l, { w: 800 })));
    sub.match(/.{1,26}(\s|$)/g)?.forEach((l, i) => (body += T(w * 0.1, h * (0.64 + i * 0.035), h * 0.026, l.trim(), { op: 0.88 })));
    body += btn(w * 0.1, h * 0.84, w * 0.8, h * 0.07, cta);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w * SCALE}" height="${h * SCALE}" viewBox="0 0 ${w} ${h}">${defs}${body}${demo}</svg>`;
}

await mkdir(OUT, { recursive: true });
for (const [slot, [desk, mob, theme, lines, sub, cta]] of Object.entries(SLOTS)) {
  if (desk) {
    await sharp(Buffer.from(banner(desk[0], desk[1], theme, lines, sub, cta))).webp({ quality: 88 }).toFile(path.join(OUT, `demo-ad-${slot}.webp`));
  }
  if (mob && (!desk || mob[0] !== desk[0] || mob[1] !== desk[1] || !desk)) {
    await sharp(Buffer.from(banner(mob[0], mob[1], theme, lines, sub, cta))).webp({ quality: 88 }).toFile(path.join(OUT, `demo-ad-${slot}${desk ? "-m" : ""}.webp`));
  }
  console.log(`${slot}: ${desk ? desk.join("×") : "—"} / ${mob ? mob.join("×") : "—"}`);
}
