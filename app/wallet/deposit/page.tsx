import Link from "next/link";
import { redirect } from "next/navigation";
import { get } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { CountryFlag } from "@/components/CountryFlag";
import { CopyUsername } from "@/components/CopyUsername";
import { depositAvailability, getVendors, VENDOR_REGIONS, whatsappHref } from "@/lib/vendors";

export const dynamic = "force-dynamic";

function VerifiedMark({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 text-[#2EC5FF] ${className}`} fill="currentColor" role="img" aria-label="Verified vendor">
      <path d="M12 1.8 14.5 4l3.2-.3.9 3.1 2.9 1.6-1.3 3 1.3 3-2.9 1.6-.9 3.1-3.2-.3L12 21l-2.5-2.2-3.2.3-.9-3.1L2.5 14.4l1.3-3-1.3-3 2.9-1.6.9-3.1 3.2.3Z" />
      <path d="m8.8 12.2 2.1 2.1 4.3-4.4" stroke="#0B0F14" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function WhatsAppGlyph({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 1.9a8.1 8.1 0 1 1-4.1 15.1l-.4-.2-3 .8.8-2.9-.2-.4A8.1 8.1 0 0 1 12 3.9Zm-3.1 4c-.2 0-.5.1-.7.4-.3.3-.9.9-.9 2.1s.9 2.4 1 2.6c.1.2 1.7 2.7 4.2 3.7 2.1.8 2.5.7 3 .6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2 0-.1-.2-.2-.4-.3l-1.5-.7c-.2-.1-.4-.1-.5.1l-.7.9c-.1.2-.3.2-.5.1-.2-.1-.9-.3-1.7-1.1-.6-.6-1.1-1.3-1.2-1.5-.1-.2 0-.3.1-.4l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.3 0-.4l-.7-1.6c-.2-.4-.3-.4-.5-.4Z" />
    </svg>
  );
}

const STEPS: [string, string][] = [
  ["Open the vendor chat", "Tap the WhatsApp button. Your username is already written into the message."],
  ["Send your username", "The vendor prices the top-up and confirms how to pay in the chat."],
  ["Credits arrive", "Once paid, the vendor sends credits to that exact username. Your wallet updates."],
];

export default async function DepositPage() {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+add+credits");

  const fresh = await get<any>("SELECT country FROM users WHERE id=$1", [Number(user.id)]);
  const wallet = await get<any>("SELECT entry_credits FROM wallets WHERE user_id=$1", [Number(user.id)]);
  const balance = Number(wallet?.entry_credits ?? 0);
  const username = String(user.username ?? "player");
  const country = String(fresh?.country ?? "").trim();
  const vendors = await getVendors();
  const availability = depositAvailability(country, vendors);
  const vendor = availability.vendor;
  const liveCountries = vendors.filter((v) => v.status === "online").map((v) => v.country);
  const vendorByCountry = new Map(vendors.map((v) => [v.country, v]));
  const regionRows = [
    ...VENDOR_REGIONS.map((region) => ({
      country: region.country,
      countryCode: region.countryCode,
      currency: region.currency,
      image: vendorByCountry.get(region.country)?.image || region.image,
    })),
    ...vendors
      .filter((v) => !VENDOR_REGIONS.some((r) => r.country === v.country))
      .map((v) => ({ country: v.country, countryCode: v.countryCode, currency: v.currency, image: v.image })),
  ];

  const regionState = (name: string) => {
    if (vendor && vendor.country === name) return "live" as const;
    if (availability.viewerCountry && availability.viewerCountry === name) return "yours" as const;
    return "soon" as const;
  };

  return (
    <div className="w-full space-y-4 pb-2 pt-2">
      <div className="club-enter">
        <Link href="/wallet" className="inline-flex items-center gap-1.5 text-sm font-bold text-[#93A1B3] transition-colors hover:text-[#2EC5FF]">
          <span aria-hidden>←</span> Wallet
        </Link>
        <h1 className="mt-2 font-display text-[42px] font-extrabold leading-none text-[#F5F7FA] sm:text-[52px]">Add credits</h1>
        <p className="mt-2 max-w-2xl text-sm font-medium text-[#93A1B3]">
          Buy credits from your country&apos;s verified vendor on WhatsApp. Send your username and the vendor credits it
          to your wallet.
        </p>
      </div>

      {username.startsWith("guest_") && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-amber-300/40 bg-amber-300/[0.07] px-4 py-3">
          <p className="max-w-2xl text-xs leading-relaxed text-amber-100/90">
            You are playing as a guest. Create a free account first so your purchased credits stay linked to a username
            you control — guest accounts are tied to this browser.
          </p>
          <Link href="/login" className="club-ghost min-h-9 shrink-0 text-xs">
            Create account
          </Link>
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Balance + username */}
        <section className="club-card p-5 sm:p-6" aria-label="Your balance and username">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#93A1B3]">Your balance</p>
              <p className="mt-1 font-display text-[52px] font-extrabold leading-none tabular-nums text-[#F5F7FA] sm:text-[60px]">
                {balance.toLocaleString()}
                <span className="ml-2 align-middle font-sans text-base font-bold text-[#F5F7FA]/50">credits</span>
              </p>
            </div>
            <Link href="/wallet" className="club-ghost min-h-9 text-xs">
              Wallet history
            </Link>
          </div>

          <div className="mt-5 rounded-[8px] border border-[#2EC5FF]/30 bg-[#2EC5FF]/[0.06] p-4">
            <p className="text-[11px] font-black uppercase tracking-wider text-[#7FE3FF]">Send this username</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <CopyUsername
                username={username}
                label="your username"
                textClassName="font-display text-xl font-extrabold text-[#F5F7FA]"
                iconSize={15}
              />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#93A1B3]">
              The vendor credits this exact username. Tap it to copy before you chat — never give out your password.
            </p>
          </div>
        </section>

        {/* How it works */}
        <section className="club-card p-5" aria-labelledby="how-heading">
          <h2 id="how-heading" className="font-display text-[22px] font-extrabold leading-none text-[#F5F7FA]">
            How it works
          </h2>
          <ol className="mt-3 space-y-3">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="flex gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#2EC5FF] font-data text-sm font-black text-[#04222e]" aria-hidden>
                  {i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-[#F5F7FA]">{title}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-[#93A1B3]">{body}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      {/* Vendor for this player */}
      <section aria-labelledby="vendor-heading">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2 px-1">
          <h2 id="vendor-heading" className="font-display text-[26px] font-extrabold leading-none text-[#F5F7FA]">
            Your vendor
          </h2>
          {vendor && <CountryFlag country={vendor.country} size={15} withName className="text-sm font-bold text-[#93A1B3]" />}
        </div>

        {availability.state === "available" && vendor && (
          <div className="club-card overflow-hidden">
            <div className="grid sm:grid-cols-[240px_minmax(0,1fr)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={vendor.image} alt="" className="h-44 w-full object-cover sm:h-full" />
              <div className="p-5 sm:p-6">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-[30px] font-extrabold leading-none text-[#F5F7FA]">{vendor.name}</h3>
                  {vendor.verified && <VerifiedMark />}
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/50 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-black text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" aria-hidden /> Online
                  </span>
                </div>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-[#93A1B3]">
                  <span>Verified vendor</span>
                  <span aria-hidden>·</span>
                  <span>{vendor.hours}</span>
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {vendor.payments.map((p) => (
                    <span key={p} className="rounded-full border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[11px] font-bold text-[#F5F7FA]/70">
                      {p}
                    </span>
                  ))}
                </div>
                <a
                  href={whatsappHref(vendor, username)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="press mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-[8px] bg-[#25D366] px-5 text-[15px] font-black text-[#04220f] transition-all hover:brightness-110 active:scale-[0.99] sm:w-auto"
                >
                  <WhatsAppGlyph />
                  Chat on WhatsApp
                </a>
                <p className="mt-2.5 text-xs leading-relaxed text-[#93A1B3]">
                  Opens WhatsApp with <span className="font-bold text-[#F5F7FA]/80">@{username}</span> already in the message.
                  The vendor&apos;s number stays private — you never need to type it.
                </p>
              </div>
            </div>
          </div>
        )}

        {availability.state === "offline" && vendor && (
          <div className="club-card overflow-hidden">
            <div className="grid sm:grid-cols-[240px_minmax(0,1fr)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={vendor.image} alt="" className="h-40 w-full object-cover opacity-70 sm:h-full" />
              <div className="p-5 sm:p-6">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-[28px] font-extrabold leading-none text-[#F5F7FA]">{vendor.name}</h3>
                  {vendor.verified && <VerifiedMark />}
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/50 bg-amber-300/10 px-2.5 py-1 text-[11px] font-black text-amber-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden /> Offline
                  </span>
                </div>
                <p className="mt-2 text-sm font-semibold text-[#F5F7FA]">Vendor is offline</p>
                <p className="mt-1 text-sm leading-relaxed text-[#93A1B3]">
                  {vendor.name} is not taking top-ups right now. Try again during opening hours: {vendor.hours}.
                </p>
                <button type="button" disabled className="club-solid mt-4 min-h-11 w-full cursor-not-allowed opacity-60 sm:w-auto">
                  Vendor is offline
                </button>
              </div>
            </div>
          </div>
        )}

        {(availability.state === "other_region" || availability.state === "no_country") && (
          <div className="club-card p-5 sm:p-6">
            <div className="flex items-start gap-3.5">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-amber-300/40 bg-amber-300/10 text-amber-300" aria-hidden>
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11Z" />
                  <circle cx="12" cy="10" r="2.6" />
                </svg>
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-[26px] font-extrabold leading-none text-[#F5F7FA]">
                  {availability.state === "no_country" ? "Set your country first" : "Not available in your region"}
                </h3>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#93A1B3]">
                  {availability.state === "no_country"
                    ? "Add your country to your profile and we will point you at the verified vendor for your region." + (liveCountries.length ? ` Verified vendors are live in ${liveCountries.join(", ")} today.` : " No vendor is online right now.")
                    : `Verified vendors are live in ${liveCountries.length ? liveCountries.join(", ") : "no regions"} so far. We are onboarding vendors in the regions below — ${availability.viewerCountry} is not covered yet.`}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href="/profile" className="club-ghost min-h-10 text-xs">
                    {availability.state === "no_country" ? "Set country in profile" : "Update country in profile"}
                  </Link>
                  {availability.state === "other_region" && vendor && (
                    <span className="inline-flex min-h-10 items-center gap-2 rounded-[6px] border border-white/10 bg-white/[0.04] px-3 text-xs font-bold text-[#F5F7FA]/60">
                      <VerifiedMark className="h-4 w-4" /> Live now: {vendor.country} — {vendor.name}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Region directory */}
      <section aria-labelledby="regions-heading">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2 px-1">
          <h2 id="regions-heading" className="font-display text-[26px] font-extrabold leading-none text-[#F5F7FA]">
            Vendor regions
          </h2>
          <span className="text-xs font-semibold text-[#93A1B3]">Only verified vendors are shown as live</span>
        </div>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {regionRows.map((region) => {
            const state = regionState(region.country);
            return (
              <li key={region.country} className="club-card overflow-hidden">
                <div className="relative h-20 w-full bg-[#18212C]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {region.image && <img src={region.image} alt="" className={`h-full w-full object-cover ${state === "soon" ? "opacity-55 grayscale-[0.35]" : ""}`} />}
                  <span className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#0B0F14] to-transparent" aria-hidden />
                </div>
                <div className="p-3">
                  <p className="flex items-center gap-1.5 text-sm font-bold text-[#F5F7FA]">
                    <CountryFlag country={region.country} size={13} />
                    <span className="min-w-0 truncate">{region.country}</span>
                  </p>
                  <p
                    className={`mt-1.5 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-black ${
                      state === "live"
                        ? "border-emerald-400/50 bg-emerald-400/10 text-emerald-300"
                        : state === "yours"
                          ? "border-amber-300/50 bg-amber-300/10 text-amber-300"
                          : "border-white/15 bg-white/[0.05] text-[#93A1B3]"
                    }`}
                  >
                    {state === "live" ? "Live now" : state === "yours" ? "Not your region yet" : "Coming soon"}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <p className="rounded-[8px] border border-white/10 bg-white/[0.03] px-4 py-3 text-xs leading-relaxed text-[#93A1B3]">
        Pay only inside the vendor chat you open from this page. NUZEK staff never ask for your password, and vendor
        numbers are kept private — the WhatsApp button is the only contact point. Prices and payment options are set by
        the vendor.
      </p>
    </div>
  );
}
