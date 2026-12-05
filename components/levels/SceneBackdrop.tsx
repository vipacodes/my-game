"use client";

/**
 * Original illustrated backdrops for the Gem Rush adventure — one painted
 * scene per chapter plus a generic dusk scene for the level map. Pure inline
 * SVG + CSS (no network assets), fixed behind the page content.
 */

const SPARKS = [
  [8, 18, 7, 0],
  [22, 64, 9, 1.4],
  [37, 30, 6, 2.6],
  [51, 78, 8, 0.8],
  [64, 22, 6, 3.4],
  [76, 58, 9, 1.9],
  [88, 36, 7, 2.2],
  [94, 74, 6, 0.4],
  [15, 42, 5, 4.1],
  [45, 12, 5, 3.0],
  [70, 90, 7, 1.1],
  [30, 88, 6, 2.8],
];

function Sparks({ color }: { color: string }) {
  return (
    <>
      {SPARKS.map(([x, y, s, d], i) => (
        <span
          key={i}
          className="animate-drift absolute rounded-full"
          style={
            {
              left: `${x}%`,
              top: `${y}%`,
              height: s,
              width: s,
              background: color,
              boxShadow: `0 0 ${s * 2}px ${s / 2}px ${color}55`,
              "--dur": `${6 + (i % 5)}s`,
              "--delay": `${d}s`,
            } as any
          }
        />
      ))}
    </>
  );
}

export function SceneBackdrop({ chapter }: { chapter: number | "map" }) {
  if (chapter === 2) {
    return (
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden>
        <div className="absolute inset-0" style={{ background: "linear-gradient(180deg,#150731 0%,#2b1155 42%,#120626 100%)" }} />
        {/* cavern ceiling + stalactites */}
        <svg className="absolute inset-x-0 top-0 h-[42vh] w-full" viewBox="0 0 400 160" preserveAspectRatio="none">
          <polygon points="0,0 400,0 400,52 352,34 318,86 288,40 246,96 210,44 168,90 128,38 92,84 54,36 0,72" fill="#0d0420" />
          <polygon points="60,0 74,0 67,44" fill="#1d0b3d" />
          <polygon points="150,0 162,0 156,36" fill="#241048" />
          <polygon points="262,0 276,0 269,50" fill="#1d0b3d" />
          <polygon points="340,0 350,0 345,32" fill="#241048" />
        </svg>
        {/* crystal shards */}
        <svg className="absolute bottom-[6vh] left-[4vw] h-40 w-32 opacity-80" viewBox="0 0 60 90">
          <polygon points="30,4 44,34 36,86 24,86 16,34" fill="#7c3aed" opacity="0.75" />
          <polygon points="30,4 36,34 30,86 24,86 18,34" fill="#c4b5fd" opacity="0.5" />
          <polygon points="12,40 20,58 16,86 8,86 6,58" fill="#6d28d9" opacity="0.6" />
          <polygon points="48,46 54,62 52,86 44,86 42,62" fill="#6d28d9" opacity="0.6" />
        </svg>
        <svg className="absolute bottom-[10vh] right-[5vw] h-32 w-28 opacity-70" viewBox="0 0 60 90">
          <polygon points="30,8 42,36 35,86 25,86 18,36" fill="#8b5cf6" opacity="0.7" />
          <polygon points="30,8 35,36 30,86 25,86 20,36" fill="#ddd6fe" opacity="0.45" />
        </svg>
        <div className="animate-pulse-soft absolute bottom-[4vh] left-[6vw] h-24 w-40 rounded-full bg-violet-500/25 blur-3xl" />
        <div className="animate-pulse-soft absolute bottom-[12vh] right-[6vw] h-20 w-36 rounded-full bg-fuchsia-500/20 blur-3xl" style={{ animationDelay: "1.1s" }} />
        <Sparks color="#c4b5fd" />
      </div>
    );
  }

  if (chapter === 3) {
    return (
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden>
        <div className="absolute inset-0" style={{ background: "linear-gradient(180deg,#0b2b4d 0%,#155a8a 46%,#0a2038 100%)" }} />
        {/* sun + rays */}
        <div className="absolute right-[10vw] top-[8vh] h-28 w-28 rounded-full bg-amber-200/90 blur-[2px]" style={{ boxShadow: "0 0 80px 30px rgba(253,230,138,0.45)" }} />
        <svg className="absolute inset-0 h-full w-full opacity-25" viewBox="0 0 100 100" preserveAspectRatio="none">
          <polygon points="86,10 40,0 46,4" fill="#fde68a" />
          <polygon points="86,10 60,26 66,30" fill="#fde68a" />
          <polygon points="86,10 30,14 32,20" fill="#fde68a" />
        </svg>
        {/* clouds */}
        <svg className="absolute left-[-6vw] top-[24vh] h-24 w-72 opacity-70" viewBox="0 0 200 70">
          <ellipse cx="60" cy="46" rx="52" ry="20" fill="#e0f2fe" />
          <ellipse cx="105" cy="36" rx="40" ry="17" fill="#f0f9ff" />
          <ellipse cx="150" cy="48" rx="44" ry="16" fill="#e0f2fe" />
        </svg>
        <svg className="animate-drift absolute right-[8vw] top-[46vh] h-20 w-60 opacity-50" viewBox="0 0 200 70" style={{ "--dur": "11s" } as any}>
          <ellipse cx="60" cy="46" rx="50" ry="18" fill="#e0f2fe" />
          <ellipse cx="110" cy="36" rx="38" ry="15" fill="#f0f9ff" />
          <ellipse cx="150" cy="48" rx="40" ry="14" fill="#e0f2fe" />
        </svg>
        <svg className="animate-drift absolute left-[16vw] top-[68vh] h-16 w-52 opacity-40" viewBox="0 0 200 70" style={{ "--dur": "13s", "--delay": "2s" } as any}>
          <ellipse cx="70" cy="44" rx="56" ry="18" fill="#e0f2fe" />
          <ellipse cx="130" cy="38" rx="40" ry="14" fill="#f0f9ff" />
        </svg>
        <Sparks color="#bae6fd" />
      </div>
    );
  }

  if (chapter === 1) {
    return (
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden>
        <div className="absolute inset-0" style={{ background: "linear-gradient(180deg,#123524 0%,#1d4d2f 44%,#0c2418 100%)" }} />
        {/* sun glow + hills */}
        <div className="absolute left-[12vw] top-[10vh] h-24 w-24 rounded-full bg-amber-200/80 blur-[2px]" style={{ boxShadow: "0 0 70px 26px rgba(253,230,138,0.35)" }} />
        <svg className="absolute inset-x-0 bottom-0 h-[38vh] w-full" viewBox="0 0 400 150" preserveAspectRatio="none">
          <path d="M0 90 Q60 40 130 78 T260 70 T400 84 V150 H0 Z" fill="#16402a" />
          <path d="M0 116 Q80 78 170 106 T400 104 V150 H0 Z" fill="#0e2c1c" />
          <circle cx="70" cy="104" r="4" fill="#fbbf24" opacity="0.8" />
          <circle cx="210" cy="96" r="3" fill="#fbbf24" opacity="0.7" />
          <circle cx="330" cy="102" r="4" fill="#fbbf24" opacity="0.8" />
        </svg>
        <Sparks color="#fde68a" />
      </div>
    );
  }

  // map / generic dusk
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden>
      <div className="absolute inset-0" style={{ background: "linear-gradient(180deg,#141a33 0%,#232a4d 46%,#10132a 100%)" }} />
      <svg className="absolute inset-x-0 bottom-0 h-[30vh] w-full" viewBox="0 0 400 120" preserveAspectRatio="none">
        <path d="M0 70 Q70 30 150 62 T300 56 T400 66 V120 H0 Z" fill="#191f3a" />
        <path d="M0 92 Q90 62 190 84 T400 82 V120 H0 Z" fill="#12162c" />
      </svg>
      <div className="absolute left-[16vw] top-[12vh] h-20 w-20 rounded-full bg-amber-300/70 blur-[2px]" style={{ boxShadow: "0 0 60px 22px rgba(252,211,77,0.3)" }} />
      <Sparks color="#fcd34d" />
    </div>
  );
}