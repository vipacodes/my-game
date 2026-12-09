/**
 * NUZEK GAMES logo — lime angular N in an octagon plate (owner's mark).
 * Green lives here only; the UI accent is signal cyan.
 * Mirrors public/nuzek-logo.svg (favicon / external use).
 */
export function LogoMark({ size = 36, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="NUZEK GAMES logo"
      className={className}
    >
      <polygon points="18,3 46,3 61,18 61,46 46,61 18,61 3,46 3,18" fill="#121821" stroke="rgba(255,255,255,0.16)" strokeWidth="1.5" />
      <path d="M14 50V14h9l18 21V14h9v36h-9L23 29v21z" fill="#D7FF3F" />
    </svg>
  );
}

export function LogoLockup({ markSize = 36 }: { markSize?: number }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark size={markSize} />
      <span className="flex flex-col leading-none">
        <span className="font-display text-[25px] font-extrabold italic leading-none tracking-tight text-[#F5F7FA]">
          NUZEK
        </span>
        <span className="mt-0.5 font-data text-[10px] font-semibold uppercase tracking-[0.34em] text-[#D7FF3F]">
          Games
        </span>
      </span>
    </span>
  );
}
