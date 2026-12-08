"use client";

import { useCallback, useEffect, useState } from "react";
import type { HomepageSlide } from "@/lib/slides";

const TONES = ["emerald", "fuchsia", "sky", "amber", "zinc"] as const;

interface FormState {
  eyebrow: string;
  title: string;
  sub: string;
  imageUrl: string;
  ctaLabel: string;
  ctaHref: string;
  tone: string;
  isActive: boolean;
  startsAt: string;
  endsAt: string;
}

const EMPTY: FormState = {
  eyebrow: "",
  title: "",
  sub: "",
  imageUrl: "",
  ctaLabel: "",
  ctaHref: "",
  tone: "emerald",
  isActive: true,
  startsAt: "",
  endsAt: "",
};

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function SlidesManager() {
  const [items, setItems] = useState<HomepageSlide[]>([]);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/slides", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not load slides.");
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (e: any) {
      setError(e?.message || "Could not load slides.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function act(body: any): Promise<boolean> {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/slides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Request failed.");
      await load();
      return true;
    } catch (e: any) {
      setError(e?.message || "Request failed.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      eyebrow: form.eyebrow,
      title: form.title,
      sub: form.sub,
      imageUrl: form.imageUrl,
      ctaLabel: form.ctaLabel,
      ctaHref: form.ctaHref,
      tone: form.tone,
      isActive: form.isActive,
      startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
      endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
    };
    const ok = editingId
      ? await act({ op: "update", id: editingId, ...payload })
      : await act({ op: "create", ...payload });
    if (ok) {
      setForm(EMPTY);
      setEditingId(null);
    }
  }

  function edit(s: HomepageSlide) {
    setEditingId(s.id);
    setForm({
      eyebrow: s.eyebrow,
      title: s.title,
      sub: s.sub,
      imageUrl: s.imageUrl,
      ctaLabel: s.ctaLabel,
      ctaHref: s.ctaHref,
      tone: s.tone,
      isActive: s.isActive,
      startsAt: toLocalInput(s.startsAt),
      endsAt: toLocalInput(s.endsAt),
    });
    setError("");
  }

  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value }));

  return (
    <div className="space-y-4">
      <ol className="divide-y divide-white/[0.06] rounded-xl border border-white/10 bg-[#121821]">
        {items.length === 0 && (
          <li className="px-4 py-6 text-center text-sm text-[#93A1B3]">No homepage slides yet.</li>
        )}
        {items.map((s, i) => (
          <li key={s.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
            <span className="w-6 shrink-0 text-center font-data text-sm font-bold tabular-nums text-[#93A1B3]">{i + 1}</span>
            <span className="min-w-[180px] flex-1">
              <span className="block truncate text-sm font-bold text-[#F5F7FA]">{s.title}</span>
              <span className="block truncate text-xs text-[#93A1B3]">
                {s.eyebrow || "â€”"} Â· {s.isActive ? "Active" : "Hidden"} Â· {s.tone}
                {s.imageUrl ? ` Â· ${s.imageUrl}` : ""}
              </span>
            </span>
            <button type="button" disabled={busy || i === 0} onClick={() => act({ op: "move", id: s.id, dir: -1 })} className="club-ghost px-2 py-1.5 text-xs disabled:opacity-40" aria-label={`Move ${s.title} up`}>â†‘</button>
            <button type="button" disabled={busy || i === items.length - 1} onClick={() => act({ op: "move", id: s.id, dir: 1 })} className="club-ghost px-2 py-1.5 text-xs disabled:opacity-40" aria-label={`Move ${s.title} down`}>â†“</button>
            <button type="button" disabled={busy} onClick={() => act({ op: "toggle", id: s.id, active: !s.isActive })} className="club-ghost px-3 py-1.5 text-xs">
              {s.isActive ? "Deactivate" : "Activate"}
            </button>
            <button type="button" disabled={busy} onClick={() => edit(s)} className="club-ghost px-3 py-1.5 text-xs">Edit</button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm(`Delete slide "${s.title}"?`)) act({ op: "delete", id: s.id });
              }}
              className="rounded-lg border border-rose-400/40 px-3 py-1.5 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/10"
            >
              Delete
            </button>
          </li>
        ))}
      </ol>

      {error && (
        <p role="alert" className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-sm font-semibold text-rose-300">
          {error}
        </p>
      )}

      <form onSubmit={submit} className="rounded-xl border border-white/10 bg-[#121821] p-4">
        <h3 className="font-display text-[20px] leading-none text-[#F5F7FA]">
          {editingId ? `Edit slide #${editingId}` : "New slide"}
        </h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Headline *</span>
            <input required value={form.title} onChange={set("title")} className="club-field" placeholder="e.g. Sunday Blitz â€” Gem Rush ladder" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Eyebrow</span>
            <input value={form.eyebrow} onChange={set("eyebrow")} className="club-field" placeholder="e.g. Tournament announcement" />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Description</span>
            <input value={form.sub} onChange={set("sub")} className="club-field" placeholder="Short supporting line (real details only)" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Artwork path or URL</span>
            <input value={form.imageUrl} onChange={set("imageUrl")} className="club-field" placeholder="/games/match3.jpg" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Tone</span>
            <select value={form.tone} onChange={set("tone")} className="club-field">
              {TONES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Button label</span>
            <input value={form.ctaLabel} onChange={set("ctaLabel")} className="club-field" placeholder="Join now" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Button link</span>
            <input value={form.ctaHref} onChange={set("ctaHref")} className="club-field" placeholder="/tournaments/12" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Show from (optional)</span>
            <input type="datetime-local" value={form.startsAt} onChange={set("startsAt")} className="club-field" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Hide after (optional, shows countdown)</span>
            <input type="datetime-local" value={form.endsAt} onChange={set("endsAt")} className="club-field" />
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold text-[#93A1B3]">
            <input type="checkbox" checked={form.isActive} onChange={set("isActive")} className="h-4 w-4" />
            Active on homepage
          </label>
        </div>
        <div className="mt-4 flex gap-2">
          <button type="submit" disabled={busy || !form.title.trim()} className="club-solid px-4 py-2 text-sm disabled:opacity-50">
            {busy ? "Savingâ€¦" : editingId ? "Save changes" : "Add slide"}
          </button>
          {editingId && (
            <button
              type="button"
              className="club-ghost px-4 py-2 text-sm"
              onClick={() => {
                setEditingId(null);
                setForm(EMPTY);
                setError("");
              }}
            >
              Cancel edit
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
