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

/** [light, mid, dark, edge] per colour index — cut-jewel palette. */
const GEM_GRADS: [string, string, string, string][] = [
  ["#fff8d9", "#fbbf24", "#b45309", "#713f12"], // 0 topaz
  ["#e0f2fe", "#38bdf8", "#1d4ed8", "#1e3a8a"], // 1 sapphire
  ["#d1fae5", "#34d399", "#047857", "#064e3b"], // 2 emerald
  ["#fee2e2", "#f87171", "#b91c1c", "#7f1d1d"], // 3 ruby
  ["#f3e8ff", "#c084fc", "#7e22ce", "#4c1d95"], // 4 amethyst
  ["#fce7f3", "#f472b6", "#be185d", "#831843"], // 5 rose quartz
];

/** Outer silhouette per index — six distinct cut shapes. */
const GEM_SHAPES: string[] = [
  // 0 round brilliant (decagon)
  "M20 4.5 27.5 7.5 33 13 34.5 21 31 28.5 20 35 9 28.5 5.5 21 7 13 12.5 7.5Z",
  // 1 cushion (rounded square)
  "M15.5 6.5h9a9 9 0 0 1 9 9v9a9 9 0 0 1-9 9h-9a9 9 0 0 1-9-9v-9a9 9 0 0 1 9-9Z",
  // 2 emerald step cut (octagon)
  "M12 5h16l7 7v16l-7 7H12l-7-7V12Z",
  // 3 pear / teardrop
  "M20 4c6.5 5.5 11 11.5 11 18.5a11 11 0 1 1-22 0C9 15.5 13.5 9.5 20 4Z",
  // 4 marquise (pointed oval)
  "M20 3.5C26.5 10 30 15.5 30 20c0 4.5-3.5 10-10 16.5C13.5 30 10 24.5 10 20c0-4.5 3.5-10 10-16.5Z",
  // 5 heart
  "M20 34.5C11 27 6 20 6 14 6 9 9.8 5.8 13.8 5.8c2.6 0 4.9 1.4 6.2 3.8 1.3-2.4 3.6-3.8 6.2-3.8 4 0 7.8 3.2 7.8 8.2 0 6-5 13-14 20.5Z",
];

const BRILLIANT_RAYS = [
  [20, 4.5], [27.5, 7.5], [33, 13], [34.5, 21], [31, 28.5],
  [20, 35], [9, 28.5], [5.5, 21], [7, 13], [12.5, 7.5],
];

function SpecialBadge({ kind }: { kind: string }) {
  return (
    <g>
      <circle cx={20} cy={20} r={9.3} fill="url(#tpBadge)" stroke="#fcd34d" strokeWidth={1.2} />
      {kind === "row" && (
        <g>
          <rect x={14.6} y={18.3} width={8} height={3.4} rx={1.7} fill="#fff" />
          <path d="M22.6 18.3 26.8 20l-4.2 1.7Z" fill="#fff" />
          <path d="M15.8 18.3 13.6 16.6l3.2.5ZM15.8 21.7l-2.2 1.7 3.2-.5Z" fill="#fca5a5" />
          <circle cx={13.4} cy={20} r={1.5} fill="#fbbf24" />
        </g>
      )}
      {kind === "col" && (
        <g transform="rotate(90 20 20)">
          <rect x={14.6} y={18.3} width={8} height={3.4} rx={1.7} fill="#fff" />
          <path d="M22.6 18.3 26.8 20l-4.2 1.7Z" fill="#fff" />
          <path d="M15.8 18.3 13.6 16.6l3.2.5ZM15.8 21.7l-2.2 1.7 3.2-.5Z" fill="#fca5a5" />
          <circle cx={13.4} cy={20} r={1.5} fill="#fbbf24" />
        </g>
      )}
      {kind === "bomb" && (
        <g>
          <circle cx={19.4} cy={21.2} r={5.1} fill="#111827" stroke="#fff" strokeWidth={1.2} />
          <path d="M17 19.6a3.6 3.6 0 0 1 2.7-1.7" stroke="rgba(255,255,255,0.75)" strokeWidth={1.2} fill="none" strokeLinecap="round" />
          <path d="M22.4 17.4c1.4-1.9 3-2.2 4-1.6" stroke="#fbbf24" strokeWidth={1.4} fill="none" strokeLinecap="round" />
          <circle cx={27} cy={15.2} r={1.6} fill="#fde047" />
        </g>
      )}
      {kind === "ball" && (
        <g>
          {Array.from({ length: 8 }, (_, k) => {
            const a = (k * Math.PI) / 4;
            const x1 = 20 + Math.cos(a) * 4.4;
            const y1 = 20 + Math.sin(a) * 4.4;
            const x2 = 20 + Math.cos(a) * 8.1;
            const y2 = 20 + Math.sin(a) * 8.1;
            return <line key={k} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#fff" strokeWidth={1.6} strokeLinecap="round" />;
          })}
          <circle cx={20} cy={20} r={3} fill="#fff" />
        </g>
      )}
      {kind === "prop" && (
        <g>
          {[0, 90, 180, 270].map((r) => (
            <path key={r} d="M20 20 20 11.5A8.5 8.5 0 0 1 26.5 15.2Z" transform={`rotate(${r} 20 20)`} fill="#fff" opacity={0.92} />
          ))}
          <circle cx={20} cy={20} r={2.2} fill="#fcd34d" stroke="#92400e" strokeWidth={0.8} />
        </g>
      )}
    </g>
  );
}

/** One faceted cut jewel. `c` is the colour index (0-5); each index is a distinct cut. */
export function GemSvg({ c, special, className }: { c: number; special?: string | null; className?: string }) {
  const i = ((c % 6) + 6) % 6;
  const [light, , , edge] = GEM_GRADS[i];
  const shape = GEM_SHAPES[i];
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <defs>
        {GEM_GRADS.map((g, idx) => (
          <radialGradient key={idx} id={`tpR${idx}`} cx="35%" cy="28%" r="80%">
            <stop offset="0%" stopColor={g[0]} />
            <stop offset="48%" stopColor={g[1]} />
            <stop offset="100%" stopColor={g[2]} />
          </radialGradient>
        ))}
        <radialGradient id="tpBadge" cx="35%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="100%" stopColor="#0b1020" />
        </radialGradient>
      </defs>
      {/* contact shadow */}
      <ellipse cx={20} cy={35.4} rx={9.6} ry={2.3} fill="rgba(8,5,18,0.32)" />
      <g fill={`url(#tpR${i})`} stroke={edge} strokeWidth={1.3} strokeLinejoin="round">
        <path d={shape} />
      </g>
      {/* inset cut line */}
      <path d={shape} transform="translate(5.6 5.6) scale(0.72)" fill="none" stroke="rgba(255,255,255,0.34)" strokeWidth={1} strokeLinejoin="round" />
      {i === 0 && (
        <g stroke="rgba(255,255,255,0.30)" strokeWidth={0.9}>
          {BRILLIANT_RAYS.map(([x, y], k) => (
            <line key={k} x1={20} y1={20} x2={x} y2={y} />
          ))}
          <path d="M20 11 25.5 13.5 29 19 27.5 25.5 20 29 12.5 25.5 11 19 14.5 13.5Z" fill="rgba(255,255,255,0.20)" stroke="rgba(255,255,255,0.45)" strokeWidth={1} />
        </g>
      )}
      {i === 1 && (
        <g>
          <rect x={12.5} y={12.5} width={15} height={15} rx={5.5} fill="rgba(255,255,255,0.16)" stroke="rgba(255,255,255,0.4)" strokeWidth={1} />
          <path d="M9 9l4 4M31 9l-4 4M9 31l4-4M31 31l-4-4" stroke="rgba(255,255,255,0.28)" strokeWidth={0.9} />
        </g>
      )}
      {i === 2 && (
        <g stroke="rgba(255,255,255,0.32)" strokeWidth={1} fill="none">
          <path d="M14.5 9.5h11l5 5v11l-5 5h-11l-5-5v-11Z" />
          <path d="M17 14h6l3 3v6l-3 3h-6l-3-3v-6Z" fill="rgba(255,255,255,0.18)" stroke="rgba(255,255,255,0.45)" />
          <path d="M12 5l2.5 4.5M28 5l-2.5 4.5M12 35l2.5-4.5M28 35l-2.5-4.5" strokeWidth={0.9} />
        </g>
      )}
      {i === 3 && (
        <g stroke="rgba(255,255,255,0.30)" strokeWidth={0.9} fill="none">
          <path d="M20 4v5M12.5 26.5l-3 2M27.5 26.5l3 2M20 35v-4" />
        </g>
      )}
      {i === 4 && (
        <g stroke="rgba(255,255,255,0.30)" strokeWidth={0.9} fill="none">
          <path d="M10 20h20M20 3.5v5M20 36.5v-5" />
        </g>
      )}
      {i === 5 && (
        <path d="M20 12.5c-1.6-2.6-3.6-4-6-4" stroke="rgba(255,255,255,0.35)" strokeWidth={1} fill="none" strokeLinecap="round" />
      )}
      {/* specular */}
      <ellipse cx={14.2} cy={10.6} rx={4.4} ry={2.3} fill="rgba(255,255,255,0.8)" transform="rotate(-24 14.2 10.6)" />
      <circle cx={24.6} cy={9.4} r={1.3} fill={light} opacity={0.9} />
      <path d="M28.5 27.5a10.5 10.5 0 0 1-6 5.4" stroke="rgba(255,255,255,0.35)" strokeWidth={1.1} fill="none" strokeLinecap="round" />
      {special && <SpecialBadge kind={special} />}
    </svg>
  );
}
