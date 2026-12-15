import { GAME_LIST } from "@/lib/games";
import { currentUser } from "@/lib/session";
import { PracticeButton } from "@/components/games/PracticeButton";
import { DifficultyPicker } from "@/components/DifficultyPicker";
import { createPracticeAction } from "../actions";
import { redirect } from "next/navigation";
import { GAMES_PAUSED_MESSAGE, gameAvailability, getSettings, gamesPaused } from "@/lib/settings";

export const dynamic = "force-dynamic";

const BLURB: Record<string, string> = {
  chess: "Full 1v1 board against the house bot. Undo and move hints included.",
  match3: "8×12 score attack against the house bot — practise cascades, specials and direct swaps.",
  quiz: "3:00 blitz with identical unique questions. First correct answer scores +1; Sudden Death on tie.",
  pool: "Standard 8-ball with deterministic physics and cue spin.",
  penalty: "Swipe to place your shot or dive against the house goalkeeper.",
};

const TILE_FRAME: Record<string, { ring: string; scale: string }> = {
  chess: { ring: "ring-[#c2944a]/70", scale: "scale-[1.10]" },
  match3: { ring: "ring-[#7054C9]/70", scale: "scale-[1.04]" },
  quiz: { ring: "ring-[#247AA5]/70", scale: "scale-[1.12]" },
  pool: { ring: "ring-[#27836C]/70", scale: "scale-[1.10]" },
  penalty: { ring: "ring-[#c2944a]/70", scale: "scale-[1.18]" },
};

export default async function PracticePage() {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+practice");
  const settings = await getSettings();
  if (settings["practice.enabled"] === "0") redirect("/games?error=" + encodeURIComponent("Practice is currently unavailable."));
  if (gamesPaused(settings)) redirect("/games?error=" + encodeURIComponent(GAMES_PAUSED_MESSAGE));
  // Coming-soon games (and catalogue placeholders) have no practice session open.
  const playable = GAME_LIST.filter((g) => gameAvailability(settings, g).playable);
  return (
    <div className="w-full space-y-6">
      <div className="club-enter club-rule pb-4 pt-5">
        <p className="club-kicker">House bot · zero stakes</p>
        <h1 className="mt-2 font-display text-[40px] leading-none text-[#F5F7FA] sm:text-[50px]">
          Practice against the house bot
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#93A1B3]">
          Sharpen up across every open game at your own pace with zero entry credits at stake. Chess
          practice includes move hints and undo.
        </p>
        <div className="mt-4">
          <DifficultyPicker />
          <p className="mt-1.5 text-[11px] text-[#93A1B3]">Chosen here, applies when the practice match starts — remembered for next time.</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {playable.map((g) => {
          const tile = TILE_FRAME[g.slug] ?? { ring: "ring-[#d6cfbe]", scale: "scale-105" };
          return (
            <div
              key={g.slug}
              className="club-card flex flex-col gap-3 p-5 transition-colors hover:border-white/20"
            >
              <div className="flex items-center gap-3.5">
                <span className={`relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-[#18212C] ring-2 ${tile.ring}`}>
                  <img
                    src={`/games/${g.slug}.jpg`}
                    alt={g.name}
                    className={`h-full w-full object-cover ${tile.scale}`}
                  />
                </span>
                <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">{g.name}</h2>
              </div>
              <p className="text-xs leading-relaxed text-[#93A1B3]">{BLURB[g.slug] ?? ""}</p>
              <div className="mt-auto pt-2">
                <PracticeButton
                  game={g.slug}
                  action={createPracticeAction}
                  label="Start practice"
                  className="club-matchpoint w-full justify-center"
                />
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-center text-xs text-[#93A1B3]">
        Practice rooms never affect credits or player rankings.
      </p>
    </div>
  );
}
