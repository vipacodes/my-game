/**
 * NUZEK GAMES logo — angular N in an octagon plate (owner's mark).
 * The player site keeps the lime mark; the separate admin panel uses purple
 * so the control panel is visually distinct at a glance.
 * Mirrors public/nuzek-logo.svg (favicon / external use).
 */
export type LogoVariant = "player" | "admin";

const LOGO_TONES: Record<
  LogoVariant,
  { mark: string; sub: string; subLabel: string; name: string }
> = {
  player: { mark: "#D7FF3F", sub: "#D7FF3F", subLabel: "Games", name: "NUZEK GAMES logo" },
  admin: { mark: "#A855F7", sub: "#C084FC", subLabel: "Admin", name: "NUZEK Platform Admin logo" },
};

export function LogoMark({
  size = 36,
  className = "",
  variant = "player",
}: {
  size?: number;
  className?: string;
  variant?: LogoVariant;
}) {
  const tone = LOGO_TONES[variant];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label={tone.name}
      className={className}
    >
      <polygon points="18,3 46,3 61,18 61,46 46,61 18,61 3,46 3,18" fill="#121821" stroke="rgba(255,255,255,0.16)" strokeWidth="1.5" />
      <path d="M14 50V14h9l18 21V14h9v36h-9L23 29v21z" fill={tone.mark} />
    </svg>
  );
}

export function LogoLockup({
  markSize = 36,
  variant = "player",
}: {
  markSize?: number;
  variant?: LogoVariant;
}) {
  const tone = LOGO_TONES[variant];
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark size={markSize} variant={variant} />
      <span className="flex flex-col leading-none">
        <span className="font-display text-[25px] font-extrabold italic leading-none tracking-tight text-[#F5F7FA]">
          NUZEK
        </span>
        <span
          className="mt-0.5 font-data text-[10px] font-semibold uppercase tracking-[0.34em]"
          style={{ color: tone.sub }}
        >
          {tone.subLabel}
        </span>
      </span>
    </span>
  );
}
