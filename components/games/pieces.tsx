/**
 * Photorealistic Staunton cutouts: warm ivory and cool charcoal lacquer.
 * Each square-sized PNG carries real highlights, turned sidewalls and a contact
 * shadow, so pieces read as upright objects rather than flat board glyphs.
 */
const PIECE_ASSET_NAMES: Record<string, string> = {
  P: "pawn",
  R: "rook",
  N: "knight",
  B: "bishop",
  Q: "queen",
  K: "king",
};

export function PieceSvg({ piece, className }: { piece: string; className?: string }) {
  const kind = piece?.[1]?.toUpperCase() ?? "";
  const asset = PIECE_ASSET_NAMES[kind];
  if (!asset) return null;

  const color = piece?.[0]?.toLowerCase() === "w" ? "white" : "black";
  return (
    <svg
      viewBox="0 0 256 256"
      preserveAspectRatio="xMidYMid meet"
      className={className}
      style={{ filter: "drop-shadow(0 1.25px 1.25px rgba(0,0,0,0.48))" }}
      aria-hidden="true"
      focusable="false"
    >
      <image
        href={`/chess-pieces/${color}-${asset}.png`}
        x="0"
        y="0"
        width="256"
        height="256"
        preserveAspectRatio="none"
      />
    </svg>
  );
}

export const GEM_NAMES = ["Topaz", "Sapphire", "Emerald", "Ruby", "Amethyst", "Rose Quartz"];

/** Saturated candy-jewel palette: [highlight, body, deep, rim, spark]. */
export const GEM_COLORS = [
  { light: "#fff8c4", mid: "#ffd23f", deep: "#f59e0b", rim: "#9a4a06", spark: "#ffe066" }, // 0 topaz — sun drop
  { light: "#ddf7ff", mid: "#45c8ff", deep: "#2563eb", rim: "#172f86", spark: "#7dd3fc" }, // 1 sapphire — cushion
  { light: "#dcffed", mid: "#38e39b", deep: "#059669", rim: "#064e3b", spark: "#6ee7b7" }, // 2 emerald — hexagon
  { light: "#ffe3d9", mid: "#ff6355", deep: "#dc2438", rim: "#7f1022", spark: "#ff8a75" }, // 3 ruby — teardrop
  { light: "#f0e2ff", mid: "#a875ff", deep: "#7331d8", rim: "#3b1478", spark: "#c4a4ff" }, // 4 amethyst — diamond
  { light: "#ffe2f1", mid: "#ff70b3", deep: "#d6247a", rim: "#7c1147", spark: "#ff9ccd" }, // 5 rose quartz — heart
] as const;

export const PRISM_COLORS = ["#ff5d5d", "#ffd23f", "#4ade80", "#45c8ff", "#a875ff", "#ff70b3"] as const;

/** Six chunky, unmistakable silhouettes (colour + shape redundancy). */
const GEM_SHAPES: string[] = [
  // 0 round brilliant
  "M24 5.5 31.8 7.8 38.2 14 41 22.5 39.5 31.2 34 38.2 24 42 14 38.2 8.5 31.2 7 22.5 9.8 14 16.2 7.8Z",
  // 1 cushion square
  "M16.5 7h15c6.2 0 9.5 3.3 9.5 9.5v15c0 6.2-3.3 9.5-9.5 9.5h-15C10.3 41 7 37.7 7 31.5v-15C7 10.3 10.3 7 16.5 7Z",
  // 2 bold hexagon
  "M15.5 6.5h17L41 24l-8.5 17.5h-17L7 24Z",
  // 3 plump teardrop
  "M24 4.8c7.8 7.8 13.8 15 13.8 22.6a13.8 13.8 0 1 1-27.6 0C10.2 19.8 16.2 12.6 24 4.8Z",
  // 4 chunky diamond
  "M24 4.5 40.5 24 24 43.5 7.5 24Z",
  // 5 heart
  "M24 41.2C13.2 32.8 6.8 25.6 6.8 18 6.8 12.5 10.8 8.8 15.4 8.8c3.6 0 6.7 2 8.6 5 1.9-3 5-5 8.6-5 4.6 0 8.6 3.7 8.6 9.2 0 7.6-6.4 14.8-17.2 23.2Z",
];

/**
 * Shared gradients & clip paths — mount ONCE per screen instead of repeating
 * seven <defs> blocks inside each of 96 cells. SVG url(#…) resolves document-wide.
 */
export function GemDefs() {
  return (
    <svg width="0" height="0" className="pointer-events-none absolute" aria-hidden focusable="false">
      <defs>
        {GEM_COLORS.map((g, i) => (
          <linearGradient key={i} id={`grGem${i}`} x1="18%" y1="8%" x2="78%" y2="96%">
            <stop offset="0%" stopColor={g.light} />
            <stop offset="34%" stopColor={g.mid} />
            <stop offset="100%" stopColor={g.deep} />
          </linearGradient>
        ))}
        {GEM_SHAPES.map((d, i) => (
          <clipPath key={i} id={`grClip${i}`}>
            <path d={d} />
          </clipPath>
        ))}
        <linearGradient id="grGloss" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.58" />
          <stop offset="55%" stopColor="#ffffff" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="grBallCore" cx="36%" cy="30%" r="76%">
          <stop offset="0%" stopColor="#475082" />
          <stop offset="55%" stopColor="#1d2140" />
          <stop offset="100%" stopColor="#0b0d1f" />
        </radialGradient>
        <radialGradient id="grBombCore" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#4b5563" />
          <stop offset="55%" stopColor="#1f2433" />
          <stop offset="100%" stopColor="#0b0e17" />
        </radialGradient>
        <linearGradient id="grStripe" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor="#fff7d6" />
          <stop offset="100%" stopColor="#fcd34d" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function RocketArt({ vertical, colour }: { vertical: boolean; colour: number }) {
  return (
    <g transform={vertical ? "rotate(90 24 24)" : undefined}>
      <g clipPath={`url(#grClip${colour})`}>
        <rect x="4" y="16" width="40" height="4.6" fill="url(#grStripe)" />
        <rect x="4" y="27.4" width="40" height="4.6" fill="url(#grStripe)" />
        <rect x="4" y="20.6" width="40" height="6.8" fill="rgba(255,255,255,0.22)" />
      </g>
      {/* outward twin arrowheads + exhaust sparks */}
      <path d="M13.5 24 6.8 20.4v7.2ZM34.5 24l6.7-3.6v7.2Z" fill="#fff" stroke="#f59e0b" strokeWidth="0.9" strokeLinejoin="round" />
      <circle cx="24" cy="24" r="3.1" fill="#fff" stroke="#f59e0b" strokeWidth="1" />
    </g>
  );
}

function SpecialArt({ kind, colour }: { kind: string; colour: number }) {
  const pal = GEM_COLORS[colour];
  if (kind === "row" || kind === "col") {
    return <RocketArt vertical={kind === "col"} colour={colour} />;
  }
  if (kind === "bomb") {
    return (
      <g>
        <circle cx="24" cy="25.5" r="12.2" fill="url(#grBombCore)" stroke={pal.spark} strokeWidth="1.6" />
        <path d="M13.5 22.5h21M13.5 28.5h21" stroke={pal.mid} strokeWidth="2.6" opacity="0.9" />
        <ellipse cx="19.6" cy="20.6" rx="3.2" ry="1.8" fill="rgba(255,255,255,0.55)" transform="rotate(-28 19.6 20.6)" />
        <rect x="21.6" y="11.6" width="4.8" height="3.6" rx="1" fill="#fbbf24" stroke="#92400e" strokeWidth="0.8" />
        <path d="M24 11.8c.8-3.4 3.2-4.6 5.8-4.2" stroke="#fbbf24" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <path
          className="gr-fuse-spark"
          d="M31 3.6 32.1 6.4 35 7.2 32.1 8.2 31 11 29.9 8.2 27 7.2 29.9 6.4Z"
          fill="#fff7ad"
          stroke="#fb923c"
          strokeWidth="0.7"
        />
      </g>
    );
  }
  if (kind === "ball") {
    return (
      <g>
        <circle cx="24" cy="24" r="18.6" fill="url(#grBallCore)" stroke="#0b0d1f" strokeWidth="1.2" />
        <g className="gr-prism-spin">
          {PRISM_COLORS.map((col, k) => {
            const a0 = (k * 60 * Math.PI) / 180;
            const a1 = ((k + 1) * 60 * Math.PI) / 180;
            const x0 = 24 + Math.cos(a0) * 16.6;
            const y0 = 24 + Math.sin(a0) * 16.6;
            const x1 = 24 + Math.cos(a1) * 16.6;
            const y1 = 24 + Math.sin(a1) * 16.6;
            return (
              <path
                key={k}
                d={`M${x0.toFixed(2)} ${y0.toFixed(2)} A16.6 16.6 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`}
                fill="none"
                stroke={col}
                strokeWidth="3.4"
                strokeLinecap="round"
              />
            );
          })}
          {PRISM_COLORS.map((col, k) => {
            const a = ((k * 60 + 28) * Math.PI) / 180;
            const x = 24 + Math.cos(a) * 10.4;
            const y = 24 + Math.sin(a) * 10.4;
            return <circle key={k} cx={x.toFixed(2)} cy={y.toFixed(2)} r="1.9" fill={col} stroke="#fff" strokeWidth="0.5" />;
          })}
        </g>
        <path d="M24 15.5 26.2 21.8 32.5 24 26.2 26.2 24 32.5 21.8 26.2 15.5 24 21.8 21.8Z" fill="#fff" />
        <circle cx="17.5" cy="14.5" r="2" fill="rgba(255,255,255,0.85)" />
      </g>
    );
  }
  if (kind === "prop") {
    return (
      <g>
        <circle cx="24" cy="24" r="14.2" fill="rgba(12,20,38,0.55)" stroke="#bae6fd" strokeWidth="1.3" strokeDasharray="3 2.2" />
        <g className="gr-prop-spin">
          {[0, 90, 180, 270].map((deg) => (
            <path
              key={deg}
              d="M24 24 22.2 11.2c4.6-.4 8.6 2.8 9.2 7.4Z"
              transform={`rotate(${deg} 24 24)`}
              fill="#f0f9ff"
              stroke={pal.deep}
              strokeWidth="0.8"
              strokeLinejoin="round"
            />
          ))}
        </g>
        <circle cx="24" cy="24" r="3.4" fill="#fde047" stroke="#92400e" strokeWidth="1" />
        <circle cx="23" cy="23" r="1" fill="#fff" />
      </g>
    );
  }
  return null;
}

function FacetLines({ i }: { i: number }) {
  if (i === 0) {
    return (
      <g stroke="rgba(255,255,255,0.34)" strokeWidth="0.9" fill="none">
        <path d="M24 13.5 31.5 17 34 24.5 30.5 32 24 35 16.5 31.5 14 24 17 17Z" fill="rgba(255,255,255,0.16)" />
        <path d="M24 5.5v8M38.2 14l-6.7 3M34 38.2l-3.5-6.2M14 38.2l2.5-6.7M9.8 14l7.2 3M41 22.5l-7 2M7 22.5l7 1.5" />
      </g>
    );
  }
  if (i === 2) {
    return <path d="M18 13h12l6 11-6 11H18l-6-11Z" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.38)" strokeWidth="1" />;
  }
  if (i === 4) {
    return (
      <g stroke="rgba(255,255,255,0.36)" strokeWidth="1" fill="none">
        <path d="M24 4.5 31.5 24 24 43.5 16.5 24Z" fill="rgba(255,255,255,0.14)" />
        <path d="M7.5 24h33" />
      </g>
    );
  }
  if (i === 1) {
    return <rect x="14" y="13.5" width="20" height="21" rx="6.5" fill="rgba(255,255,255,0.13)" stroke="rgba(255,255,255,0.34)" strokeWidth="1" />;
  }
  return null;
}

/**
 * One glossy candy-jewel (`c` = colour 0..5). Specials are full-tile designs so
 * Rockets, TNT, Light Balls and Propellers read instantly at phone sizes.
 * Requires `<GemDefs />` once on the page (mounted by Match3Board & level views).
 */
export function GemSvg({ c, special, className }: { c: number; special?: string | null; className?: string }) {
  const i = ((Math.floor(Number(c) || 0) % 6) + 6) % 6;
  const pal = GEM_COLORS[i];
  const shape = GEM_SHAPES[i];
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden focusable="false">
      <ellipse cx="24" cy="41.8" rx="12.5" ry="2.8" fill="rgba(5,7,18,0.42)" />
      {special === "ball" ? (
        <SpecialArt kind="ball" colour={i} />
      ) : (
        <g>
          <path d={shape} fill={`url(#grGem${i})`} stroke={pal.rim} strokeWidth="1.7" strokeLinejoin="round" />
          {/* upper dome sheen + lower bounce light */}
          <path d={shape} transform="translate(4.8 4.2) scale(0.8)" fill="url(#grGloss)" />
          <FacetLines i={i} />
          <ellipse cx="16.8" cy="13.4" rx="5.2" ry="2.6" fill="rgba(255,255,255,0.78)" transform="rotate(-26 16.8 13.4)" />
          <circle cx="29.8" cy="11.6" r="1.5" fill="#fff" opacity="0.9" />
          <path d="M33.5 33.5a13 13 0 0 1-8 5" stroke="rgba(255,255,255,0.32)" strokeWidth="1.3" fill="none" strokeLinecap="round" />
          {special && <SpecialArt kind={special} colour={i} />}
        </g>
      )}
    </svg>
  );
}
