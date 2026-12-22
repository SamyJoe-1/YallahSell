/**
 * The pop-up's artwork: the campaign's snow globe (home banner) with a winners'
 * podium inside, framed by the pine and gold ornaments of the "Products of the
 * Year" product photos. Pure markup, decorative.
 *
 * `yp-*` classes carry the motion (year-popup.css). An animated group never has
 * its own `transform` attribute: CSS would replace it, so position and motion
 * sit on separate groups.
 */

const rad = (deg: number): number => (deg * Math.PI) / 180;

/** One pine branch from (0,0): stem plus needles, seeded so it never changes. */
function branch(angle: number, length: number, seed: number): { stem: string; needles: string } {
  let s = seed;
  const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647;
  const at = (d: number): [number, number] => {
    const sag = (d * d) / 900; // the tip droops
    return [Math.cos(rad(angle)) * d, Math.sin(rad(angle)) * d + sag];
  };
  let needles = "";
  for (let d = 4; d <= length; d += 3) {
    const [x, y] = at(d);
    const reach = 15 * (1 - (d / length) * 0.55);
    for (const side of [-1, 1]) {
      const a = rad(angle + side * (34 + rnd() * 22));
      const l = reach * (0.75 + rnd() * 0.5);
      needles += `M${x.toFixed(1)} ${y.toFixed(1)}l${(Math.cos(a) * l).toFixed(1)} ${(Math.sin(a) * l).toFixed(1)}`;
    }
  }
  const [mx, my] = at(length / 2);
  const [ex, ey] = at(length);
  return { stem: `M0 0Q${mx.toFixed(1)} ${(my - 2).toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`, needles };
}

const BRANCHES = [
  { ...branch(3, 158, 11), color: "#14503c" },
  { ...branch(66, 104, 29), color: "#14503c" },
  { ...branch(17, 136, 47), color: "#1f7253" },
  { ...branch(50, 116, 83), color: "#1f7253" },
  { ...branch(33, 112, 131), color: "#35976f" },
];

function Ornament({ x, y, drop, r, tone, delay }: { x: number; y: number; drop: number; r: number; tone: "gold" | "blue" | "red"; delay: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="yp-swing" style={{ animationDelay: `${delay}s` }}>
        <path d={`M0 0V${drop}`} stroke="#ffdd94" strokeWidth="1" />
        <rect x="-2.5" y={drop - 1} width="5" height="4" rx="1" fill="#ffdd94" />
        <circle cy={drop + r + 2} r={r} fill={`url(#yp-${tone})`} />
        <path d={`M${-r * 0.5} ${drop + r * 0.75}q${r * 0.18}-${r * 0.38} ${r * 0.55}-${r * 0.42}`} stroke="#fff" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.8" />
      </g>
    </g>
  );
}

/** Pine and ornaments in the top corner; `flip` mirrors it for the other side. */
export function PineCorner({ flip = false }: { flip?: boolean }) {
  return (
    <svg viewBox="0 0 176 140" aria-hidden className={`yp-pine absolute top-0 w-[112px] sm:w-[176px] ${flip ? "right-0 -scale-x-100" : "left-0"}`}>
      {BRANCHES.map((b, i) => (
        <g key={i} fill="none" strokeLinecap="round">
          <path d={b.stem} stroke="#5b3d2a" strokeWidth="2.4" />
          <path d={b.needles} stroke={b.color} strokeWidth="1.7" />
        </g>
      ))}
      {[
        [26, 10], [62, 8], [104, 16], [140, 30], [46, 38], [84, 52], [22, 58], [52, 78], [30, 92],
      ].map(([x, y], i) => (
        <g key={i} className="yp-light" style={{ animationDelay: `${(i % 4) * -0.7}s` }}>
          <circle cx={x} cy={y} r="6" fill="#ffce6b" opacity="0.28" />
          <circle cx={x} cy={y} r="2" fill="#fff1c9" />
        </g>
      ))}
      <Ornament x={118} y={22} drop={14} r={10} tone="gold" delay={0} />
      <Ornament x={74} y={34} drop={20} r={12} tone="blue" delay={-1.1} />
      <Ornament x={34} y={48} drop={26} r={10} tone="gold" delay={-2} />
      <Ornament x={94} y={10} drop={12} r={6.5} tone="red" delay={-0.6} />
    </svg>
  );
}

/** Snow on the stage: [left %, size px, seconds, delay]. */
const FLAKES: Array<[number, number, number, number]> = [
  [5, 4, 7, 0], [13, 6, 5.5, -2], [22, 3, 8, -5], [31, 5, 6.2, -1], [38, 3, 7.4, -3.5], [47, 4, 6.6, -4.8],
  [56, 3, 8.2, -2.4], [64, 6, 5.8, -0.6], [71, 4, 7.1, -5.6], [79, 3, 6.4, -3], [87, 5, 5.6, -1.6], [95, 4, 7.8, -4.2],
];

export function StageSnow() {
  return (
    <div className="pointer-events-none absolute inset-0">
      {FLAKES.map(([left, size, seconds, delay], i) => (
        <i
          key={i}
          className="yp-fall absolute top-0 rounded-full bg-white"
          style={{ left: `${left}%`, width: size, height: size, opacity: 0.35 + size * 0.09, animationDuration: `${seconds}s`, animationDelay: `${delay}s` }}
        />
      ))}
    </div>
  );
}

/** Flakes inside the globe: [x, y, r, seconds, delay]. */
const GLOBE_FLAKES: Array<[number, number, number, number, number]> = [
  [186, 78, 1.6, 4.2, 0], [198, 96, 2.2, 3.6, -1.2], [210, 66, 1.4, 4.8, -2.6], [222, 84, 2, 3.9, -0.7], [234, 60, 1.5, 4.4, -3],
  [247, 76, 2.2, 3.7, -1.9], [259, 62, 1.6, 4.6, -0.3], [271, 82, 2, 4, -2.2], [283, 74, 1.5, 3.8, -3.3], [294, 98, 2.1, 4.3, -1.5],
];

function Reindeer({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 48) scale(0.95)`}>
      <path d="M11 2l10 5 6-3M8 4l7 8 7 1M-10 3l-7 7-8-2M-7 5l-6 8-8 1M19-25c-2-6 1-10-1-15M18-33l-5-4M21-25c1-6 5-8 5-13" fill="none" stroke="#ffdd94" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M-17-2c0-7 12-7 20-7 7 0 9-4 12-12l12 0c4 2 3 5-1 6l-7 1c-1 6-3 10-7 14-6 5-21 5-26 4-4-1-3-4-3-6ZM-16-5l-5-4 1 6Z" fill="#ffdd94" />
    </g>
  );
}

/** Santa's sleigh as a small gold silhouette, far behind the globe. */
function FarSleigh() {
  return (
    <g transform="translate(0 6)">
      <g className="yp-sleigh">
        <g transform="scale(0.34)">
          <path d="M108 50C140 46 160 44 228 45" stroke="#ffdd94" strokeWidth="1.6" fill="none" />
          <path d="M84 54c-1-16 3-22 9-24-5-9 4-19 12-10 3 4 2 9-1 11 3 3 5 6 5 23ZM40 24h26v28H40ZM60 34h20v18H60Z" fill="#ffdd94" />
          <path d="M30 46c-3-9-1-14 6-15 1 12 8 15 20 15h42c8 0 11-6 10-13 10 2 13 14 6 23-3 5-9 7-17 7H48c-11 0-16-7-18-17Z" fill="#ffdd94" />
          <path d="M46 63v9M96 63v9M30 72h82c9 0 13-5 11-11" stroke="#ffdd94" strokeWidth="3" fill="none" strokeLinecap="round" />
          <Reindeer x={170} />
          <Reindeer x={228} />
        </g>
      </g>
    </g>
  );
}

function GlobePine({ x, s }: { x: number; s: number }) {
  return (
    <g transform={`translate(${x} 172) scale(${s})`}>
      <path d="M0-62 13-40H8L20-22h-6L25-4h-50l11-18h-6L-8-40h-5Z" fill="#2c6d8f" />
      <path d="M0-62 13-40c-5 3-7-1-11 1-4 2-7 1-9-1-2 2-4 2-6 0ZM-20-22l5-7c5 4 8-1 13 2 6 3 11 1 16-3l6 8c-6 3-9-1-14 1-6 3-11-1-15 1-4 1-8 1-11-2Z" fill="#fff" />
    </g>
  );
}

function Sparkle({ x, y, s, delay }: { x: number; y: number; s: number; delay: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path className="yp-twinkle" style={{ animationDelay: `${delay}s` }} d="M0-8 2-2 8 0 2 2 0 8-2 2-8 0-2-2Z" fill="#fff1c9" />
    </g>
  );
}

export function Scene({ year }: { year: number }) {
  return (
    // `meet` + visible overflow: the globe is never cropped, at any card width.
    <svg direction="ltr" className="relative block h-full w-full overflow-visible" viewBox="0 0 480 240" preserveAspectRatio="xMidYMax meet" aria-hidden>
      <defs>
        <radialGradient id="yp-gold" cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#fff1c9" />
          <stop offset="0.45" stopColor="#ffb642" />
          <stop offset="1" stopColor="#b56a08" />
        </radialGradient>
        <radialGradient id="yp-blue" cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#a9c5ff" />
          <stop offset="0.45" stopColor="#2563ff" />
          <stop offset="1" stopColor="#0b2378" />
        </radialGradient>
        <radialGradient id="yp-red" cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#ffb3bc" />
          <stop offset="0.45" stopColor="#e0364a" />
          <stop offset="1" stopColor="#8a1322" />
        </radialGradient>
        <linearGradient id="yp-air" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1d49cf" />
          <stop offset="0.6" stopColor="#5f94fb" />
          <stop offset="1" stopColor="#cfe0ff" />
        </linearGradient>
        <radialGradient id="yp-glass" cx="50%" cy="50%" r="50%">
          <stop offset="0.72" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#fff" stopOpacity="0.5" />
        </radialGradient>
        <linearGradient id="yp-base" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#0b1c5c" />
          <stop offset="0.35" stopColor="#2450c8" />
          <stop offset="1" stopColor="#081541" />
        </linearGradient>
        <linearGradient id="yp-trim" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#c47c10" />
          <stop offset="0.35" stopColor="#fff1c9" />
          <stop offset="0.6" stopColor="#ffb642" />
          <stop offset="1" stopColor="#a8650a" />
        </linearGradient>
        <linearGradient id="yp-serum" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#e58a2b" />
          <stop offset="0.4" stopColor="#ffc271" />
          <stop offset="1" stopColor="#b75f12" />
        </linearGradient>
        <clipPath id="yp-clip">
          <circle cx="240" cy="116" r="74" />
        </clipPath>
      </defs>

      <FarSleigh />

      {/* Snow drifts: the back one is blue, the front one is the card itself */}
      <path d="M-600 212H-160C-60 184 40 214 130 200s170-18 250 0 170-16 260 8h440v40H-600Z" fill="#86aaf5" opacity="0.75" />

      {/* Gifts: navy box with a gold bow, and the parcel out of the logo */}
      <g transform="translate(112 168)">
        <g className="yp-gift" style={{ animationDelay: "0.75s" }}>
          <rect x="0" y="10" width="50" height="42" rx="3" fill="#2450c8" />
          <rect x="-3" y="4" width="56" height="11" rx="3" fill="#3b70f6" />
          <path d="M25 4v48" stroke="#ffb642" strokeWidth="8" />
          <path d="M25 4C12-14-4-4 25 4c29-8 13-18 0 0Z" fill="none" stroke="#ffce6b" strokeWidth="4.5" strokeLinejoin="round" />
        </g>
      </g>
      <g transform="translate(84 192)">
        <g className="yp-gift" style={{ animationDelay: "0.95s" }}>
          <rect width="30" height="28" rx="3" fill="#fff4dc" />
          <path d="M15 0v28M0 12h30" stroke="#e0364a" strokeWidth="4.5" />
          <path d="M15 0C7-11-2-5 15 0c17-5 8-11 0 0Z" fill="none" stroke="#e0364a" strokeWidth="3" strokeLinejoin="round" />
        </g>
      </g>
      <g transform="translate(320 158)">
        <g className="yp-gift" style={{ animationDelay: "0.85s" }}>
          <rect width="22" height="62" rx="2.5" fill="#ffb642" />
          <rect x="25" width="22" height="62" rx="2.5" fill="#ffb642" />
          <path d="M0 8h22M25 8h22M0 54h22M25 54h22" stroke="#e8940f" strokeWidth="2" />
          <path d="M23.5 9C20 13 19 15 19 18" stroke="#142454" strokeWidth="1.5" fill="none" />
          <path d="M23.5 14l9 7v27a2 2 0 0 1-2 2h-14a2 2 0 0 1-2-2V21Z" fill="#142454" />
          <circle cx="23.5" cy="21" r="2" fill="#ffb642" />
          <text transform="translate(27.5 46) rotate(-90)" fill="#fff" fontSize="11" fontWeight="700" fontFamily="var(--font-poppins), sans-serif">Sell</text>
        </g>
      </g>

      {/* The globe lands, shakes, then its winners pop up */}
      <g className="yp-land">
        <g className="yp-shake">
          <circle cx="240" cy="116" r="76" fill="url(#yp-air)" />
          <g clipPath="url(#yp-clip)">
            <g className="yp-burst">
              <path d="M240 116 214 20h52ZM240 116 330 60l20 44ZM240 116 150 60l-20 44Z" fill="#fff1c9" opacity="0.35" />
            </g>
            <GlobePine x={186} s={0.72} />
            <GlobePine x={296} s={0.8} />
            <GlobePine x={206} s={0.5} />
            <ellipse cx="240" cy="188" rx="92" ry="32" fill="#fff" />

            {/* Podium */}
            <g className="yp-podium">
              <path d="M188 150h34v30h-34Z" fill="#dfe9ff" />
              <path d="M258 154h34v26h-34Z" fill="#dfe9ff" />
              <path d="M220 138h40v42h-40Z" fill="#fff" />
              <path d="M187 148h34v4h-34ZM259 152h34v4h-34ZM219 135h42v5h-42Z" fill="url(#yp-trim)" />
              <g fill="#1d4fd6" fontWeight="800" textAnchor="middle" fontFamily="var(--font-poppins), sans-serif">
                <text x="240" y="160" fontSize="18">1</text>
                <text x="205" y="167" fontSize="12">2</text>
                <text x="275" y="170" fontSize="12">3</text>
              </g>
            </g>

            {/* 2: a serum bottle */}
            <g className="yp-winner" style={{ animationDelay: "1.7s" }}>
              <rect x="201" y="105" width="8" height="10" rx="3.5" fill="#142454" />
              <rect x="199" y="113" width="12" height="7" rx="1.5" fill="url(#yp-trim)" />
              <path d="M198 120h14c5 2 6 5 6 9v15a4 4 0 0 1-4 4h-18a4 4 0 0 1-4-4v-15c0-4 1-7 6-9Z" fill="url(#yp-serum)" />
              <rect x="196" y="130" width="18" height="11" rx="1.5" fill="#fff" />
              <path d="M199 134h12M201 137.500h8" stroke="#c47c10" strokeWidth="1.3" strokeLinecap="round" />
            </g>
            {/* 3: a smartwatch */}
            <g className="yp-winner" style={{ animationDelay: "1.85s" }}>
              <path d="M268 112h14l2 11h-18ZM266 141h18l-2 11h-14Z" fill="#2b3a5c" />
              <rect x="263" y="120" width="24" height="24" rx="6" fill="#142454" stroke="#c9d6ee" strokeWidth="1.6" />
              <circle cx="275" cy="132" r="7" fill="none" stroke="#5f94fb" strokeWidth="2.2" strokeDasharray="30 14" strokeLinecap="round" />
              <path d="M275 128.500v3.500l2.5 1.5" stroke="#ffce6b" strokeWidth="1.6" strokeLinecap="round" fill="none" />
            </g>
            {/* 1: headphones, cream and gold like the banner's */}
            <g className="yp-winner" style={{ animationDelay: "1.45s" }}>
              <path d="M220 116C216 74 264 74 260 116" stroke="#fff4dc" strokeWidth="6.5" fill="none" strokeLinecap="round" />
              <path d="M225 104C225 80 255 80 255 104" stroke="#d99a2b" strokeWidth="1.6" fill="none" strokeLinecap="round" />
              <rect x="212" y="107" width="15" height="27" rx="7.5" fill="url(#yp-gold)" />
              <rect x="253" y="107" width="15" height="27" rx="7.5" fill="url(#yp-gold)" />
              <rect x="223" y="109" width="8" height="23" rx="4" fill="#fff4dc" />
              <rect x="249" y="109" width="8" height="23" rx="4" fill="#fff4dc" />
            </g>

            {GLOBE_FLAKES.map(([x, y, r, seconds, delay], i) => (
              <circle key={i} className="yp-globe-flake" cx={x} cy={y} r={r} fill="#fff" style={{ animationDuration: `${seconds}s`, animationDelay: `${delay}s` }} />
            ))}
          </g>

          {/* Glass */}
          <circle cx="240" cy="116" r="76" fill="url(#yp-glass)" />
          <circle cx="240" cy="116" r="75.5" fill="none" stroke="#fff" strokeOpacity="0.75" strokeWidth="1.6" />
          <path d="M182 92c5-16 16-28 31-35" stroke="#fff" strokeWidth="5" strokeLinecap="round" fill="none" opacity="0.75" />
          <path d="M178 110v-4" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity="0.6" />
          <path d="M301 138c-4 11-11 20-20 27" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.45" />

          {/* Plinth with the campaign's slanted gold label */}
          <path d="M184 181h112l12 40a4 4 0 0 1-4 5H176a4 4 0 0 1-4-5Z" fill="url(#yp-base)" />
          <rect x="180" y="177" width="120" height="7" rx="3.5" fill="url(#yp-trim)" />
          <rect x="168" y="221" width="144" height="8" rx="4" fill="url(#yp-trim)" />
          <path d="M212 192h62l-6 23h-62Z" fill="#ffb642" />
          <text x="240" y="209.5" textAnchor="middle" fill="#142454" fontSize="17" fontWeight="800" fontStyle="italic" fontFamily="var(--font-poppins), sans-serif">
            {year}
          </text>
        </g>

        {/* The star shoots out of the globe and stays above it */}
        <g className="yp-star-launch">
          <g className="yp-star-hover">
            <circle cx="240" cy="28" r="24" fill="#ffce6b" opacity="0.22" />
            <path d="M240 8l6 12.6 13.8 1.9-10 9.7 2.4 13.700L240 39.400l-12.2 6.5 2.4-13.7-10-9.7 13.8-1.900Z" fill="url(#yp-gold)" stroke="#fff1c9" strokeWidth="1.4" strokeLinejoin="round" />
          </g>
        </g>
      </g>

      <path d="M-600 232H-160C-70 214 30 236 130 226s180-6 260 0 160-10 250 4h440v20H-600Z" fill="var(--surface-card)" stroke="#eaf1ff" strokeWidth="5" />

      <Sparkle x={158} y={62} s={0.9} delay={2} />
      <Sparkle x={326} y={48} s={0.8} delay={2.6} />
      <Sparkle x={342} y={112} s={0.6} delay={3.1} />
      <Sparkle x={146} y={128} s={0.6} delay={2.3} />
      <Sparkle x={282} y={24} s={0.6} delay={3.5} />
      <Sparkle x={196} y={22} s={0.7} delay={2.9} />
    </svg>
  );
}
