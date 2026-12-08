import { LogoMark } from "@/components/Logo";

/** Route-loading screen: NUZEK mark + load bar while the next page streams in. */
export default function Loading() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-5 py-16" role="status" aria-label="Loading">
      <div className="animate-pulse">
        <LogoMark size={64} />
      </div>
      <div className="h-1 w-40 overflow-hidden rounded-full bg-white/10">
        <div className="h-full animate-nz-load rounded-full bg-[#D7FF3F]" />
      </div>
      <p className="font-data text-[11px] font-semibold uppercase tracking-[0.3em] text-[#93A1B3]">
        Loading…
      </p>
    </div>
  );
}
