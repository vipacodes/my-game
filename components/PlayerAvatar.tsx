import Image from "next/image";
import { avatarKeyForUser } from "@/lib/avatars";

export function PlayerAvatar({
  avatarKey,
  userId,
  label,
  size = 40,
  className = "",
}: {
  avatarKey?: string | null;
  userId?: number | string | null;
  label?: string;
  size?: number;
  className?: string;
}) {
  const key = avatarKeyForUser(avatarKey, userId);

  return (
    <span
      className={`relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full border border-white/80 bg-[#e9e4d6] shadow-[inset_0_1px_2px_rgba(255,255,255,0.9),0_3px_9px_rgba(20,25,48,0.2)] ${className}`}
      style={{ width: size, height: size }}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <Image
        src={`/avatars/${key}.svg`}
        alt=""
        width={size}
        height={size}
        unoptimized
        className="h-full w-full object-cover"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-b from-white/20 via-transparent to-black/10"
      />
    </span>
  );
}
