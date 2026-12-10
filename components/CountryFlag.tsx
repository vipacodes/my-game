import { countryFlagUrl, findCountry } from "@/lib/countries";

/** Real flag chip for a stored country name/code. Renders nothing if unknown. */
export function CountryFlag({
  country,
  size = 16,
  withName = false,
  className = "",
}: {
  country: string | null | undefined;
  size?: number;
  withName?: boolean;
  className?: string;
}) {
  const name = findCountry(country)?.name ?? null;
  const url = countryFlagUrl(country);
  if (!name) return null;
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={`${name} flag`}
          width={Math.round(size * 1.5)}
          height={size}
          loading="lazy"
          className="shrink-0 rounded-[2px] border border-white/20 object-cover"
          style={{ width: Math.round(size * 1.5), height: size }}
        />
      )}
      {withName && <span>{name}</span>}
    </span>
  );
}
