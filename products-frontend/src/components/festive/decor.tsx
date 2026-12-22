/**
 * Festive artwork. Pure markup, no hooks, no ids (safe to render more than
 * once). Everything is decorative: aria-hidden, pointer-events none, and either
 * absolutely positioned or a fixed-height strip, so nothing around it moves.
 */

export function SnowflakeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {[0, 60, 120].map((a) => (
        <path key={a} transform={`rotate(${a} 12 12)`} d="M12 2.5v19M9 4.5l3 3 3-3M9 19.5l3-3 3 3" />
      ))}
    </svg>
  );
}

/** Light string hanging from the bottom edge of a positioned bar. */
export function StringLights({ compact = false }: { compact?: boolean }) {
  return (
    <div aria-hidden className={`fx fx-lights${compact ? " fx-lights-compact" : ""}`}>
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}

/** Sits on the first letter of the logo; the parent must be positioned. */
export function SantaHat({ className }: { className: string }) {
  return (
    <svg aria-hidden viewBox="0 0 64 48" className={`fx fx-hat ${className}`}>
      <path d="M9 36C10 17 25 4 41 6c11 1.5 17 11 17 22-4-6-9-8.5-13-7.5 4 4.5 5 10 5 15.500Z" fill="#d92f3f" />
      <path d="M9 36c1-15 11-26 24-29.500C24 14 20 24 20 36Z" fill="#b01f30" opacity=".55" />
      <rect x="4" y="32.5" width="50" height="11.5" rx="5.75" fill="#fff" />
      <path d="M8 41.500c12 2 30 2 42 0-2 1.7-3 2.5-5 2.500H13c-2 0-3.5-.8-5-2.500Z" fill="#c9d8f2" />
      <circle cx="57" cy="30" r="6.5" fill="#fff" />
      <path d="M52 33.500a6.5 6.5 0 0 0 11 0 6.5 6.5 0 0 1-11 0Z" fill="#c9d8f2" />
    </svg>
  );
}

/** Snow resting on the top edge of a positioned box. */
export function SnowCap({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`fx fx-cap ${className}`} />;
}

function Reindeer({ x, y, lead = false }: { x: number; y: number; lead?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="fx-gallop">
        <g fill="none" stroke="#8a5a33" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 2l10 5 6-3M8 4l7 8 7 1M-10 3l-7 7-8-2M-7 5l-6 8-8 1" />
        </g>
        <path d="M-17-2c0-7 12-7 20-7 7 0 9-4 12-12l7 1c-1 8-2 15-8 21-6 5-21 5-26 4-4-1-5-4-5-7Z" fill="#a9713f" />
        <path d="M-16-5l-5-4 1 6Z" fill="#f3e3cf" />
        <ellipse cx="23" cy="-21" rx="7.5" ry="4.2" transform="rotate(14 23 -21)" fill="#a9713f" />
        <path d="M17-24l-5-2 4 5Z" fill="#8a5a33" />
        <circle cx="22" cy="-22.5" r="1" fill="#142454" />
        <circle cx="30.5" cy="-19.5" r={lead ? 2.4 : 1.6} fill={lead ? "#ef4b5a" : "#142454"} />
        <path d="M19-25c-2-6 1-10-1-15M18-33l-5-4M21-25c1-6 5-8 5-13M23.5-31.500l5-1" fill="none" stroke="#e6cfa6" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M12-13l8 4" stroke="#ffb642" strokeWidth="2.4" strokeLinecap="round" />
      </g>
    </g>
  );
}

/** One pass across the hero: the sleigh, loaded with parcels. */
export function SleighFlyby() {
  return (
    <div aria-hidden className="fx fx-flight">
      <svg viewBox="0 0 270 90" className="fx-sleigh">
        <g fill="#ffdd94" className="fx-trail">
          <circle cx="6" cy="60" r="1.8" />
          <circle cx="16" cy="72" r="1.2" />
          <circle cx="2" cy="78" r="1.4" />
          <circle cx="24" cy="82" r="1.7" />
        </g>
        <path d="M108 50C140 46 160 44 168 45M168 45c26-4 44-4 58-3" stroke="#ffb642" strokeWidth="1.4" fill="none" />
        <rect x="38" y="20" width="26" height="30" rx="2" fill="#c98a4b" />
        <path d="M38 32h26M51 20v30" stroke="#ffdd94" strokeWidth="3" />
        <rect x="58" y="31" width="20" height="20" rx="2" fill="#3b70f6" />
        <path d="M68 31v20" stroke="#dbe8ff" strokeWidth="2.6" />
        <path d="M84 52c-1-14 4-21 12-21s13 8 12 21Z" fill="#d92f3f" />
        <path d="M100 38l12 7" stroke="#d92f3f" strokeWidth="6" strokeLinecap="round" />
        <circle cx="97" cy="25" r="7" fill="#f2c9a5" />
        <path d="M91 25c0 10 14 11 13.5 1-4 3-9 3-13.5-1Z" fill="#fff" />
        <path d="M89 21c1-9 10-12 15-3Z" fill="#d92f3f" />
        <path d="M89 21.500h15.5" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="88" cy="16" r="2.6" fill="#fff" />
        <path d="M30 46c-3-9-1-14 6-15 1 12 8 15 20 15h42c8 0 11-6 10-13 10 2 13 14 6 23-3 5-9 7-17 7H48c-11 0-16-7-18-17Z" fill="#1d4fd6" />
        <path d="M34 50c18 5 58 5 80 0" stroke="#ffb642" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        <path d="M46 63v9M96 63v9M30 72h82c9 0 13-5 11-11" stroke="#ffb642" strokeWidth="3" fill="none" strokeLinecap="round" />
        <Reindeer x={168} y={50} />
        <Reindeer x={228} y={48} lead />
      </svg>
    </div>
  );
}

function Pine({ x, y = 128, s = 1 }: { x: number; y?: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x="-3" y="-8" width="6" height="10" fill="#5b3d2a" />
      <path d="M0-62 13-40H8L20-22h-6L25-6h-50l11-16h-6L-8-40h-5Z" fill="var(--fx-pine)" />
      <path d="M0-62 13-40c-5 3-7-1-11 1-4 2-7 1-9-1-2 2-4 2-6 0ZM-20-22l5-7c5 4 8-1 13 2 6 3 11 1 16-3l6 8c-6 3-9-1-14 1-6 3-11-1-15 1-4 1-8 1-11-2Z" fill="var(--fx-snow)" />
    </g>
  );
}

function House({ x, y = 128, s = 1, flip = false }: { x: number; y?: number; s?: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <rect x="14" y="-56" width="9" height="18" fill="var(--fx-wall-shade)" />
      <rect x="12" y="-59" width="13" height="5" rx="2.5" fill="var(--fx-snow)" />
      <path d="M-30 2v-32L0-52l30 22V2Z" fill="var(--fx-wall)" />
      <path d="M0-52 30-30V2H8Z" fill="var(--fx-wall-shade)" opacity=".45" />
      <path d="M-37-26 0-57l37 31c2 3-1 6-5 4L0-47l-32 25c-4 2-7-1-5-4Z" fill="var(--fx-snow)" />
      <g fill="#ffca61">
        <rect x="-22" y="-24" width="12" height="12" rx="1.5" className="fx-window" />
        <rect x="12" y="-24" width="12" height="12" rx="1.5" />
        <circle cx="0" cy="-34" r="4" />
      </g>
      <path d="M-16-24v12M-22-18h12M18-24v12M12-18h12" stroke="var(--fx-wall)" strokeWidth="1.6" />
      <path d="M-5 2v-16a5 5 0 0 1 10 0V2Z" fill="#b01f30" />
      <circle cx="0" cy="-11" r="2.6" fill="none" stroke="#7fd0a3" strokeWidth="1.7" />
    </g>
  );
}

function TownTree() {
  const bulbs: Array<[number, number, string]> = [
    [-6, -66, "#ffb642"], [7, -58, "#ef4b5a"], [-13, -45, "#5f94fb"], [2, -42, "#ffb642"], [16, -38, "#ef4b5a"],
    [-22, -22, "#ef4b5a"], [-7, -20, "#ffdd94"], [9, -18, "#5f94fb"], [24, -16, "#ffb642"],
  ];
  return (
    <g transform="translate(720 128)">
      <rect x="-5" y="-10" width="10" height="12" fill="#5b3d2a" />
      <path d="M0-90 17-60h-7l17 24h-8L36-8h-72l17-28h-8l17-24h-7Z" fill="var(--fx-pine)" />
      <path d="M-13-58C-4-50 8-52 15-60M-22-34C-6-24 12-26 24-38M-31-10C-10-2 16-4 33-14" stroke="#ffdd94" strokeWidth="1.2" fill="none" opacity=".7" />
      {bulbs.map(([x, y, c], i) => (
        <circle key={i} cx={x} cy={y} r="2.8" fill={c} className={`fx-bulb fx-bulb-${i % 3}`} />
      ))}
      <path d="m0-102 3.2 7.3 8 .7-6 5.3 1.8 7.7-7-4.1-7 4.1 1.8-7.7-6-5.3 8-.7Z" fill="#ffca61" />
    </g>
  );
}

function DeliveryVan() {
  return (
    <g className="fx-van">
      <path d="M95 128l70 9V118Z" fill="#ffdd94" opacity=".28" />
      {/* The tree strapped to the roof */}
      <path d="M8 99l14-6v-4l20 5v-5l20 6-20 6v-5l-20 6v-4Z" fill="#2f8f63" />
      <path d="M16 104v-8M46 104v-9" stroke="#ef4b5a" strokeWidth="2" />
      <path d="M2 142v-34c0-3 2-5 5-5h50v39Z" fill="#fff" />
      <path d="M57 142v-37h17c4 0 6 2 8 5l7 12c4 1 6 4 6 8v12Z" fill="#ffb642" />
      <path d="M63 122v-11h10c2 0 3 1 4 2l6 9Z" fill="#142454" />
      <path d="M2 128h55v6H2Z" fill="#2563ff" />
      <path d="M22 109h14v14H22Z" fill="#c98a4b" />
      <path d="M29 109v14M22 116h14" stroke="#ffdd94" strokeWidth="2" />
      <path d="M2 104c0-3 4-3 8-3h42c4 0 7 1 7 4-8 2-10-1-17 0-8 2-12-1-20 0-8 2-14 1-20-1Z" fill="#e6efff" />
      <g>
        <circle cx="20" cy="142" r="8" fill="#0f172a" />
        <circle cx="20" cy="142" r="3" fill="#cbd5e1" />
        <circle cx="76" cy="142" r="8" fill="#0f172a" />
        <circle cx="76" cy="142" r="3" fill="#cbd5e1" />
      </g>
    </g>
  );
}

/**
 * A small snowed-in town with the delivery van still doing its rounds.
 * `slice` + `YMax` keeps the ground on the bottom edge at any width: phones see
 * the middle of the street, wide screens see all of it.
 */
export function WinterScene({ className = "", night = false }: { className?: string; night?: boolean }) {
  return (
    <div aria-hidden className={`fx fx-scene${night ? " fx-scene-night" : ""} ${className}`}>
      <svg viewBox="0 0 1440 160" preserveAspectRatio="xMidYMax slice">
        <path d="M0 112C120 84 230 84 360 102s230-22 370-18 220 30 350 14 240-22 360 4v58H0Z" fill="var(--fx-hill-far)" />
        <Pine x={52} s={0.8} />
        <Pine x={96} s={1.1} />
        <House x={186} s={0.9} />
        <Pine x={250} s={0.7} />
        <Pine x={352} s={1} />
        <House x={432} />
        <Pine x={500} s={0.9} />
        <Pine x={540} s={0.65} />
        <House x={612} s={0.95} flip />
        <TownTree />
        <House x={826} s={1.05} />
        <Pine x={894} s={1} />
        <Pine x={932} s={0.7} />
        <House x={1012} s={0.9} flip />
        <Pine x={1088} s={1.1} />
        <Pine x={1206} s={0.75} />
        <House x={1276} s={0.95} />
        <Pine x={1348} s={1.1} />
        <Pine x={1396} s={0.8} />
        <path d="M0 126c90-9 170 5 270 0s170-8 280-2 180 5 290-1 190 6 300 2 200-6 300 1v34H0Z" fill="var(--fx-hill-near)" />
        <DeliveryVan />
        <path d="M0 150c160-4 300 2 480 0s320-3 500 0 300-2 460 0v10H0Z" fill="var(--fx-snow)" />
      </svg>
    </div>
  );
}
