import { SETTINGS, SETTING_GROUPS, type SettingGroup } from "@/lib/settings";

type SettingsAction = (formData: FormData) => void | Promise<void>;

/**
 * Owner control panel: game pause + per-game coming-soon switches, editable
 * landing copy, footer text, announcement bar, practice switch and
 * game-economy numbers. Every field maps to a validated `site_settings` key;
 * blank means "use the built-in default" for text fields with defaults in
 * lib/settings.ts.
 */
export function SettingsPanel({
  settings,
  action,
}: {
  settings: Record<string, string>;
  action: SettingsAction;
}) {
  const groups = Object.keys(SETTING_GROUPS) as SettingGroup[];

  return (
    <section id="site-settings" className="club-card scroll-mt-40 p-5" aria-labelledby="site-settings-heading">
      <div className="club-rule mb-4 pb-3">
        <h2 id="site-settings-heading" className="font-display text-[22px] leading-none text-[#F5F7FA]">
          Site &amp; game settings
        </h2>
        <p className="mt-1 text-xs text-[#93A1B3]">
          Pause games, set individual games to coming soon, and edit everyday text, numbers and switches for the player website. Changes apply immediately after saving.
        </p>
      </div>

      <form action={action} className="space-y-6">
        {groups.map((group) => (
          <fieldset key={group} id={`settings-group-${group}`}>
            <legend className="font-display text-[16px] font-extrabold text-[#F5F7FA]">{SETTING_GROUPS[group].title}</legend>
            <p className="mt-0.5 text-xs text-[#93A1B3]">{SETTING_GROUPS[group].blurb}</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {SETTINGS.filter((def) => def.group === group).map((def) => {
                const id = `setting-${def.key.replace(/[^a-z0-9]+/gi, "-")}`;
                const value = settings[def.key] ?? def.default;

                if (def.type === "boolean") {
                  return (
                    <label key={def.key} htmlFor={id} className="flex items-center gap-2.5 rounded-[8px] border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm font-semibold text-[#F5F7FA]/85">
                      <input id={id} type="checkbox" name={def.key} value="1" defaultChecked={value === "1"} className="h-4 w-4 shrink-0 accent-[#2EC5FF]" />
                      <span>
                        {def.label}
                        {def.help && <span className="mt-0.5 block text-[11px] font-normal text-[#93A1B3]">{def.help}</span>}
                      </span>
                    </label>
                  );
                }

                return (
                  <label key={def.key} htmlFor={id} className="block">
                    <span className="mb-1 block text-xs font-bold text-[#93A1B3]">{def.label}</span>
                    {def.type === "textarea" ? (
                      <textarea id={id} name={def.key} defaultValue={value} rows={3} className="club-field" maxLength={600} />
                    ) : (
                      <input
                        id={id}
                        name={def.key}
                        type={def.type === "number" ? "number" : "text"}
                        inputMode={def.type === "number" ? "numeric" : undefined}
                        step={def.type === "number" ? 1 : undefined}
                        min={def.min}
                        max={def.max}
                        defaultValue={value}
                        className="club-field"
                        placeholder={def.type === "url" ? "/tournaments or https://…" : undefined}
                        maxLength={def.type === "url" ? 400 : 160}
                        autoComplete="off"
                      />
                    )}
                    {def.help && <span className="mt-1 block text-[11px] text-[#93A1B3]">{def.help}</span>}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}

        <button type="submit" className="club-matchpoint min-h-11 px-5 text-sm">
          Save site &amp; game settings
        </button>
      </form>
    </section>
  );
}
