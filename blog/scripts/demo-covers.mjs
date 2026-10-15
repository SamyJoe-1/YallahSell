/**
 * DEV ONLY — renders 8 illustrated 1600×900 (16:9) WebP covers for the demo
 * posts into backend/storage/uploads/blog/. Pure SVG → sharp, no network.
 *
 *   node blog/scripts/demo-covers.mjs
 */
import sharp from "sharp";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = path.join(ROOT, "backend", "storage", "uploads", "blog");
const W = 1600;
const H = 900;

const bg = (a, b, c) => `
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${a}"/><stop offset=".55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/>
    </linearGradient>
    <radialGradient id="glow" cx=".8" cy=".2" r=".6"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="24" stdDeviation="28" flood-color="#0b1530" flood-opacity=".28"/></filter>
    <pattern id="dots" width="36" height="36" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="2" fill="#fff" opacity=".18"/></pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#g)"/>
  <rect width="${W}" height="${H}" fill="url(#dots)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>`;

const box = (x, y, s, c1 = "#f3c27a", c2 = "#d99a4a") => `
  <g filter="url(#sh)" transform="translate(${x} ${y})">
    <polygon points="0,${s * 0.3} ${s * 0.5},0 ${s},${s * 0.3} ${s * 0.5},${s * 0.6}" fill="${c1}"/>
    <polygon points="0,${s * 0.3} ${s * 0.5},${s * 0.6} ${s * 0.5},${s * 1.2} 0,${s * 0.9}" fill="${c2}"/>
    <polygon points="${s},${s * 0.3} ${s * 0.5},${s * 0.6} ${s * 0.5},${s * 1.2} ${s},${s * 0.9}" fill="#c4863c"/>
    <polygon points="${s * 0.22},${s * 0.17} ${s * 0.72},${s * 0.47} ${s * 0.8},${s * 0.42} ${s * 0.3},${s * 0.12}" fill="#fff" opacity=".55"/>
  </g>`;

const card = (x, y, w, h, r = 28, fill = "#fff", op = 1) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" opacity="${op}" filter="url(#sh)"/>`;

const COVERS = {
  // 1 — delivery rate gauge + parcels
  "cod-delivery-rate": `${bg("#1d4fd6", "#2563ff", "#5f94fb")}
    <path d="M 560 640 A 260 260 0 0 1 1080 640" stroke="#fff" stroke-opacity=".25" stroke-width="54" fill="none" stroke-linecap="round"/>
    <path d="M 560 640 A 260 260 0 0 1 1003 456" stroke="#ffb642" stroke-width="54" fill="none" stroke-linecap="round"/>
    <text x="820" y="620" text-anchor="middle" font-family="Arial" font-weight="700" font-size="120" fill="#fff">75%</text>
    ${box(170, 470, 210)}${box(360, 560, 150)}${box(1190, 420, 240)}`,
  // 2 — price tag + coins
  "pricing-saudi": `${bg("#0f3d2e", "#0f766e", "#34d399")}
    <g filter="url(#sh)" transform="translate(520 210) rotate(-12)">
      <path d="M0 0 H420 L560 160 L420 320 H0 Z" fill="#fff"/>
      <circle cx="430" cy="160" r="26" fill="#0f766e"/>
      <rect x="60" y="90" width="260" height="34" rx="17" fill="#0f766e" opacity=".25"/>
      <rect x="60" y="150" width="190" height="80" rx="18" fill="#ffb642"/>
    </g>
    ${[0, 1, 2, 3, 4].map((i) => `<ellipse cx="1160" cy="${690 - i * 34}" rx="150" ry="42" fill="${i % 2 ? "#f5b73a" : "#ffcf6b"}" stroke="#c9881c" stroke-width="6" filter="url(#sh)"/>`).join("")}
    ${[0, 1, 2].map((i) => `<ellipse cx="330" cy="${700 - i * 34}" rx="120" ry="34" fill="${i % 2 ? "#f5b73a" : "#ffcf6b"}" stroke="#c9881c" stroke-width="6"/>`).join("")}`,
  // 3 — phone with ad creatives
  "arabic-ad-creatives": `${bg("#5b21b6", "#7c3aed", "#f472b6")}
    ${card(640, 110, 320, 680, 48, "#111827")}
    ${card(664, 160, 272, 220, 22, "#fde68a")}
    <circle cx="800" cy="270" r="62" fill="#f97316"/>
    ${card(664, 400, 272, 40, 14, "#fff", 0.9)}${card(664, 456, 190, 40, 14, "#fff", 0.5)}
    ${card(664, 650, 272, 86, 24, "#22c55e")}
    ${card(260, 260, 280, 200, 26)}${card(1060, 340, 300, 230, 26)}
    <rect x="290" y="300" width="220" height="24" rx="12" fill="#7c3aed" opacity=".3"/><rect x="290" y="346" width="150" height="24" rx="12" fill="#7c3aed" opacity=".2"/>
    <rect x="1090" y="380" width="240" height="120" rx="18" fill="#f472b6" opacity=".35"/>`,
  // 4 — handset + speech bubbles
  "confirmation-call": `${bg("#9a3412", "#ea580c", "#fbbf24")}
    <g filter="url(#sh)" transform="translate(380 260)">
      <path d="M40 60 C 10 200 120 380 280 420 L340 360 C350 340 340 320 320 312 L250 280 C232 272 214 278 204 294 L184 322 C 120 296 70 236 52 176 L84 158 C100 150 106 130 98 112 L66 40 C 58 20 36 12 18 24 Z" fill="#fff"/>
    </g>
    ${card(860, 190, 420, 150, 40)}${card(960, 380, 360, 130, 40, "#1f2937")}${card(860, 550, 300, 120, 40)}
    <rect x="910" y="245" width="300" height="22" rx="11" fill="#ea580c" opacity=".35"/><rect x="910" y="285" width="200" height="22" rx="11" fill="#ea580c" opacity=".2"/>
    <rect x="1010" y="430" width="260" height="22" rx="11" fill="#fff" opacity=".7"/>
    <rect x="910" y="600" width="200" height="22" rx="11" fill="#ea580c" opacity=".3"/>`,
  // 5 — magnifier over product grid
  "winning-products": `${bg("#0c4a6e", "#0284c7", "#67e8f9")}
    ${[0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => card(260 + c * 230, 150 + r * 210, 190, 170, 24, c === 2 && r === 1 ? "#ffb642" : "#fff", c === 2 && r === 1 ? 1 : 0.85))).join("")}
    <g filter="url(#sh)"><circle cx="850" cy="440" r="170" fill="none" stroke="#fff" stroke-width="34"/><circle cx="850" cy="440" r="150" fill="#fff" opacity=".18"/>
    <rect x="980" y="560" width="70" height="260" rx="35" fill="#fff" transform="rotate(-45 1015 690)"/></g>`,
  // 6 — browser wireframe with CTA
  "landing-pages": `${bg("#111827", "#1e3a8a", "#2563ff")}
    ${card(300, 130, 1000, 640, 32)}
    <rect x="300" y="130" width="1000" height="70" rx="32" fill="#e5e7eb"/>
    ${[0, 1, 2].map((i) => `<circle cx="${350 + i * 36}" cy="165" r="11" fill="${["#ef4444", "#f59e0b", "#22c55e"][i]}"/>`).join("")}
    <rect x="360" y="250" width="420" height="300" rx="24" fill="#dbe8ff"/>
    <rect x="830" y="270" width="400" height="40" rx="12" fill="#111827"/>
    <rect x="830" y="330" width="300" height="26" rx="10" fill="#9ca3af"/>
    <rect x="830" y="380" width="200" height="56" rx="14" fill="#ffb642"/>
    <rect x="830" y="470" width="400" height="80" rx="18" fill="#2563ff"/>
    <rect x="360" y="600" width="870" height="24" rx="10" fill="#e5e7eb"/><rect x="360" y="650" width="600" height="24" rx="10" fill="#e5e7eb"/>`,
  // 7 — box with return loop
  "return-rates": `${bg("#7f1d1d", "#dc2626", "#fb923c")}
    ${box(640, 300, 320)}
    <path d="M 420 470 A 380 280 0 1 1 1180 470" stroke="#fff" stroke-width="30" fill="none" stroke-linecap="round" stroke-dasharray="2 64"/>
    <path d="M 1180 470 l -50 -60 m 50 60 l 70 -40" stroke="#fff" stroke-width="30" stroke-linecap="round" fill="none"/>
    ${card(230, 600, 260, 120, 30)}<rect x="270" y="645" width="180" height="30" rx="12" fill="#22c55e"/>`,
  // 8 — cart + plus
  "upsells": `${bg("#065f46", "#10b981", "#bef264")}
    <g filter="url(#sh)" fill="none" stroke="#fff" stroke-width="34" stroke-linecap="round" stroke-linejoin="round">
      <path d="M 360 260 H 470 L 560 600 H 1000 L 1080 360 H 520"/>
    </g>
    <circle cx="610" cy="690" r="46" fill="#fff"/><circle cx="950" cy="690" r="46" fill="#fff"/>
    ${box(600, 300, 150, "#fde68a", "#f59e0b")}${box(760, 320, 130, "#bfdbfe", "#60a5fa")}${box(900, 330, 110, "#fbcfe8", "#ec4899")}
    <g filter="url(#sh)"><circle cx="1220" cy="260" r="110" fill="#ffb642"/><rect x="1160" y="248" width="120" height="24" rx="12" fill="#fff"/><rect x="1208" y="200" width="24" height="120" rx="12" fill="#fff"/></g>`,
};

await mkdir(OUT, { recursive: true });
for (const [name, body] of Object.entries(COVERS)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`;
  const file = path.join(OUT, `demo-${name}.webp`);
  await sharp(Buffer.from(svg)).webp({ quality: 86 }).toFile(file);
  console.log(`/uploads/blog/demo-${name}.webp`);
}
