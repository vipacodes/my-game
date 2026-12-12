import type { ReactNode } from "react";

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

/** Candy palette after the OpenGameArt "Candy Pack" beans: [highlight, body, deep, rim, spark]. */
export const GEM_COLORS = [
  { light: "#fff3b0", mid: "#ffcf3f", deep: "#f59e0b", rim: "#9a4a06", spark: "#ffe066" }, // 0 yellow bean
  { light: "#d9fbff", mid: "#3ec6e0", deep: "#1d7fd1", rim: "#14557e", spark: "#7deffb" }, // 1 teal bean
  { light: "#eaffd8", mid: "#69d84f", deep: "#3d9e26", rim: "#1e5c10", spark: "#a5f285" }, // 2 lime bean
  { light: "#ffe3d9", mid: "#ff5a4e", deep: "#e03325", rim: "#7f1022", spark: "#ff8a75" }, // 3 red bean
  { light: "#efe6ff", mid: "#9b7ede", deep: "#6d4fc2", rim: "#3b1478", spark: "#c4a4ff" }, // 4 lavender bean
  { light: "#ffe2f1", mid: "#ff6eb4", deep: "#e83e8c", rim: "#7c1147", spark: "#ff9ccd" }, // 5 pink bean
] as const;

export const PRISM_COLORS = ["#ff5d5d", "#ffd23f", "#4ade80", "#45c8ff", "#a875ff", "#ff70b3"] as const;

/**
 * Distinct glossy silhouette per colour (Royal-Match style): squircle,
 * shield, leaf, apple, hexagon and ring gem — colour is never the only cue.
 */
function GemShape({ i, pal }: { i: number; pal: (typeof GEM_COLORS)[number] }) {
  const grad = `url(#grGem${i})`;
  const rim = { stroke: pal.rim, strokeWidth: 1.7, strokeLinejoin: "round" as const };
  let body: ReactNode;
  switch (i) {
    case 0:
      body = (
        <g>
          <rect x="11" y="11" width="26" height="26" rx="7" fill={grad} {...rim} />
          <path d="M24 17.5 31 24l-7 6.5L17 24Z" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.3" strokeLinejoin="round" />
        </g>
      );
      break;
    case 1:
      body = (
        <g>
          <path d="M24 8.5 38 13v11.5c0 8.5-5.8 13.8-14 17.5C15.8 38.3 10 33 10 24.5V13Z" fill={grad} {...rim} />
          <path d="M24 13.8 33 16.8v7.7c0 5.8-4 9.4-9 12-5-2.6-9-6.2-9-12v-7.7Z" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.3" strokeLinejoin="round" />
        </g>
      );
      break;
    case 2:
      body = (
        <g>
          <path d="M37 9.5C23 11 12.5 19.5 11 36.5 27 35 36 24.5 37 9.5Z" fill={grad} {...rim} />
          <path d="M13.5 34.5C19 25 25.5 17.5 34 12" stroke="rgba(255,255,255,0.5)" strokeWidth="1.4" fill="none" strokeLinecap="round" />
          {[
            [19, 24],
            [28, 27],
            [23, 33],
          ].map(([x, y], k) => (
            <circle key={k} cx={x} cy={y} r="1.3" fill="#eaffd8" opacity="0.75" />
          ))}
        </g>
      );
      break;
    case 3:
      body = (
        <g>
          <path d="M24 17c-1.8-2.8-4.8-4-7.8-3.2C11.6 15 9.6 20.4 11 26.4c1.3 5.8 5.2 11.6 9 11.6 1.6 0 2.7-.6 4-.6s2.4.6 4 .6c3.8 0 7.7-5.8 9-11.6 1.4-6-.6-11.4-5.2-12.6-3-.8-6 .4-7.8 3.2Z" fill={grad} {...rim} />
          <path d="M24 16c-.2-3.2.8-5.6 3-7.5" stroke={pal.rim} strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <ellipse cx="30" cy="8.5" rx="4" ry="2" fill={pal.mid} stroke={pal.rim} strokeWidth="1" transform="rotate(-25 30 8.5)" />
        </g>
      );
      break;
    case 4:
      body = (
        <g>
          <polygon points="24,9 37,16.5 37,31.5 24,39 11,31.5 11,16.5" fill={grad} {...rim} />
          <polygon points="24,15.5 31.5,20 31.5,28 24,32.5 16.5,28 16.5,20" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.3" strokeLinejoin="round" />
          <path d="M24 15.5V24M16.5 20 24 24M31.5 20 24 24" stroke="rgba(255,255,255,0.35)" strokeWidth="1.1" />
        </g>
      );
      break;
    default:
      body = (
        <g>
          <circle cx="24" cy="24" r="14.5" fill={grad} {...rim} />
          <circle cx="24" cy="24" r="8.5" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="1.4" />
        </g>
      );
  }
  return (
    <g>
      {body}
      <ellipse cx="17.5" cy="13.5" rx="7.5" ry="4" fill="url(#grSheen)" transform="rotate(-24 17.5 13.5)" />
      <circle cx="29.5" cy="11.8" r="1.6" fill="#fff" opacity="0.95" />
      <path d="M15.5 30.5c5.5 4.6 12.5 5 18.5 1" stroke="rgba(255,255,255,0.38)" strokeWidth="1.3" fill="none" strokeLinecap="round" />
    </g>
  );
}

/**
 * Shared gradients — mount ONCE per screen instead of repeating <defs> blocks
 * inside each of 96 cells. SVG url(#…) resolves document-wide.
 */
export function GemDefs() {
  return (
    <svg width="0" height="0" className="pointer-events-none absolute" aria-hidden focusable="false">
      <defs>
        {GEM_COLORS.map((g, i) => (
          <linearGradient key={i} id={`grGem${i}`} x1="18%" y1="8%" x2="80%" y2="96%">
            <stop offset="0%" stopColor={g.light} />
            <stop offset="38%" stopColor={g.mid} />
            <stop offset="100%" stopColor={g.deep} />
          </linearGradient>
        ))}
        <radialGradient id="grSheen" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="55%" stopColor="#ffffff" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="grBallCore" cx="36%" cy="30%" r="78%">
          <stop offset="0%" stopColor="#475082" />
          <stop offset="55%" stopColor="#1d2140" />
          <stop offset="100%" stopColor="#0b0d1f" />
        </radialGradient>
      </defs>
    </svg>
  );
}

/** Pinwheel swirl candy (the reference game's row/column bonus). */
function SwirlDisc({ colour, spin = false }: { colour: number; spin?: boolean }) {
  const pal = GEM_COLORS[colour];
  return (
    <g>
      <circle cx="24" cy="24" r="15.5" fill={pal.deep} stroke={pal.rim} strokeWidth="1.6" />
      <g className={spin ? "gr-prism-spin" : undefined}>
        {[0, 60, 120, 180, 240, 300].map((deg) => (
          <path
            key={deg}
            d="M24 24c2.6-5.8 7.2-9.4 12.8-10-1 5.8-5.8 10-12.8 10Z"
            transform={`rotate(${deg} 24 24)`}
            fill={pal.light}
            opacity="0.92"
          />
        ))}
      </g>
      <circle cx="24" cy="24" r="15.5" fill="none" stroke={pal.rim} strokeWidth="1.6" />
      <ellipse cx="17.5" cy="13.5" rx="4.6" ry="2.3" fill="rgba(255,255,255,0.85)" transform="rotate(-28 17.5 13.5)" />
    </g>
  );
}

function SpecialArt({ kind, colour }: { kind: string; colour: number }) {
  const pal = GEM_COLORS[colour];
  if (kind === "row" || kind === "col") {
    return (
      <g transform={kind === "col" ? "rotate(90 24 24)" : undefined}>
        <SwirlDisc colour={colour} />
        {/* blast-direction chevrons on the rim */}
        <path d="M9.5 24 4 19.8v8.4Z" fill="#fff" stroke={pal.rim} strokeWidth="0.9" strokeLinejoin="round" />
        <path d="M38.5 24 44 19.8v8.4Z" fill="#fff" stroke={pal.rim} strokeWidth="0.9" strokeLinejoin="round" />
      </g>
    );
  }
  if (kind === "bomb") {
    return (
      <g>
        {/* twisted wrapper ends */}
        <path d="M12 15 4.5 19.5 8 24l-3.5 4.5L12 33c-1.2-6-1.2-12 0-18Z" fill={pal.mid} stroke={pal.rim} strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M36 15l7.5 4.5L40 24l3.5 4.5L36 33c1.2-6 1.2-12 0-18Z" fill={pal.mid} stroke={pal.rim} strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M9.5 20.5 5.5 24l4 3.5M38.5 20.5 42.5 24l-4 3.5" stroke={pal.rim} strokeWidth="1" fill="none" opacity="0.55" />
        {/* wrapped body */}
        <rect x="11" y="13.5" width="26" height="21" rx="9" fill={`url(#grGem${colour})`} stroke={pal.rim} strokeWidth="1.6" />
        <rect x="21" y="14.5" width="6" height="19" fill="rgba(255,255,255,0.5)" />
        <ellipse cx="18.5" cy="18.5" rx="4.4" ry="2.1" fill="rgba(255,255,255,0.85)" transform="rotate(-24 18.5 18.5)" />
        <path
          className="gr-fuse-spark"
          d="M38 3.4 39 6l2.6.8-2.6.9-1 2.8-1-2.8-2.6-.9L37 6Z"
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
        <circle cx="24" cy="24" r="17.5" fill="url(#grBallCore)" stroke="#ffffff" strokeWidth="1.6" />
        <g className="gr-prism-spin">
          {PRISM_COLORS.map((col, k) => {
            const a0 = (k * 60 * Math.PI) / 180;
            const a1 = ((k + 1) * 60 * Math.PI) / 180;
            const x0 = 24 + Math.cos(a0) * 16.8;
            const y0 = 24 + Math.sin(a0) * 16.8;
            const x1 = 24 + Math.cos(a1) * 16.8;
            const y1 = 24 + Math.sin(a1) * 16.8;
            return (
              <path
                key={k}
                d={`M24 24 L${x0.toFixed(2)} ${y0.toFixed(2)} A16.8 16.8 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`}
                fill={col}
                opacity="0.95"
              />
            );
          })}
        </g>
        <circle cx="24" cy="24" r="17.5" fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth="1.2" />
        <path d="M24 16.5 26 22 31.5 24 26 26 24 31.5 22 26 16.5 24 22 22Z" fill="#fff" />
        <ellipse cx="16.5" cy="12.5" rx="5" ry="2.4" fill="rgba(255,255,255,0.85)" transform="rotate(-26 16.5 12.5)" />
      </g>
    );
  }
  if (kind === "prop") {
    return (
      <g>
        {/* lollipop stick */}
        <path d="M24 24 39.5 39.5" stroke={pal.rim} strokeWidth="6.5" strokeLinecap="round" />
        <path d="M24 24 39.5 39.5" stroke="#f8f6ee" strokeWidth="4" strokeLinecap="round" />
        <SwirlDisc colour={colour} spin />
      </g>
    );
  }
  return null;
}

/**
 * One glossy candy (`c` = colour 0..5) with a distinct silhouette per colour.
 * Specials are full-tile candies of their own colour: swirl discs for line
 * blasts, a wrapped candy for TNT, a rainbow swirl for the light ball and a
 * lollipop for the propeller.
 * Requires `<GemDefs />` once on the page (mounted by Match3Board & level views).
 */
export function GemSvg({ c, special, className }: { c: number; special?: string | null; className?: string }) {
  const i = ((Math.floor(Number(c) || 0) % 6) + 6) % 6;
  const pal = GEM_COLORS[i];
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden focusable="false">
      <ellipse cx="24" cy="41.8" rx="12.5" ry="2.8" fill="rgba(5,7,18,0.38)" />
      {special ? <SpecialArt kind={special} colour={i} /> : <GemShape i={i} pal={pal} />}
    </svg>
  );
}
