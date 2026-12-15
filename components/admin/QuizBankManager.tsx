"use client";

import { useCallback, useEffect, useState } from "react";
import { QUIZ_CATEGORIES } from "@/lib/games/quizBank";

interface QuizQuestionRow {
  id: number;
  category: string;
  kind: "mcq" | "emoji";
  prompt: string;
  answer: string;
  options: string[];
  difficulty: number;
  active: boolean;
  seenCount: number;
}

interface BankHealth {
  total: number;
  active: number;
  inactive: number;
  playable: number;
  categories: { category: string; active: number; total: number }[];
  totalViews: number;
  trackedPlayers: number;
  topReaders: { userId: number; username: string; name: string; seenCount: number; pct: number }[];
}

const BULK_TEMPLATE = JSON.stringify(
  [
    {
      category: "Nigeria",
      kind: "mcq",
      prompt: "Which Nigerian state is known as the 'Centre of Excellence'?",
      options: ["Kano", "Lagos", "Rivers", "Enugu"],
      answer: "Lagos",
      difficulty: 1,
    },
    {
      category: "Emoji",
      kind: "emoji",
      prompt: "🦁 👑 🌅 🎬",
      options: ["Madagascar", "The Lion King", "Tarzan", "Zootopia"],
      answer: "The Lion King",
      difficulty: 1,
    },
  ],
  null,
  2
);

const INPUT_CLS =
  "w-full rounded-[8px] border border-white/10 bg-[#18212C] px-3 py-2 text-sm text-[#F5F7FA] placeholder:text-[#93A1B3] focus:border-[#10382b] focus:bg-[#121821] focus:outline-none";

const PAGE_SIZE = 20;

export function QuizBankManager() {
  const [items, setItems] = useState<QuizQuestionRow[]>([]);
  const [filteredTotal, setFilteredTotal] = useState(0);
  const [health, setHealth] = useState<BankHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "inactive">("all");
  const [offset, setOffset] = useState(0);

  // Add / Edit modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formCategory, setFormCategory] = useState<string>(QUIZ_CATEGORIES[0]);
  const [formKind, setFormKind] = useState<"mcq" | "emoji">("mcq");
  const [formDifficulty, setFormDifficulty] = useState<1 | 2 | 3>(1);
  const [formPrompt, setFormPrompt] = useState("");
  const [formOptions, setFormOptions] = useState<[string, string, string, string]>(["", "", "", ""]);
  const [formCorrectIdx, setFormCorrectIdx] = useState<number>(0);
  const [formActive, setFormActive] = useState(true);

  // Bulk import modal state
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState(BULK_TEMPLATE);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(offset),
        status,
      });
      if (category) qs.set("category", category);
      if (search.trim()) qs.set("q", search.trim());
      const res = await fetch(`/api/admin/quiz-questions?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ tone: "err", text: data?.error || "Could not load question bank." });
        return;
      }
      setItems(data.items ?? []);
      setFilteredTotal(Number(data.filteredTotal ?? 0));
      setHealth(data.health ?? null);
    } catch {
      setNotice({ tone: "err", text: "Network error loading Quiz Duel bank." });
    } finally {
      setLoading(false);
    }
  }, [offset, status, category, search]);

  useEffect(() => {
    const t = setTimeout(() => {
      void load();
    }, 150);
    return () => clearTimeout(t);
  }, [load]);

  function openNew() {
    setEditingId(null);
    setFormCategory(category || QUIZ_CATEGORIES[0]);
    setFormKind(category === "Emoji" ? "emoji" : "mcq");
    setFormDifficulty(1);
    setFormPrompt("");
    setFormOptions(["", "", "", ""]);
    setFormCorrectIdx(0);
    setFormActive(true);
    setEditorOpen(true);
  }

  function openEdit(row: QuizQuestionRow) {
    setEditingId(row.id);
    setFormCategory(row.category);
    setFormKind(row.kind === "emoji" ? "emoji" : "mcq");
    setFormDifficulty(row.difficulty === 3 ? 3 : row.difficulty === 2 ? 2 : 1);
    setFormPrompt(row.prompt);
    const padded: [string, string, string, string] = [
      row.options[0] ?? "",
      row.options[1] ?? "",
      row.options[2] ?? "",
      row.options[3] ?? "",
    ];
    setFormOptions(padded);
    const matchIdx = padded.findIndex((o) => o.trim().toLowerCase() === row.answer.trim().toLowerCase());
    setFormCorrectIdx(matchIdx >= 0 ? matchIdx : 0);
    setFormActive(row.active);
    setEditorOpen(true);
  }

  async function saveQuestion(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const payload = {
        op: editingId == null ? "create" : "update",
        id: editingId ?? undefined,
        category: formCategory,
        kind: formKind,
        difficulty: formDifficulty,
        prompt: formPrompt,
        options: formOptions,
        answer: formOptions[formCorrectIdx] ?? "",
        active: formActive ? 1 : 0,
      };
      const res = await fetch("/api/admin/quiz-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ tone: "err", text: data?.error || "Save failed." });
        return;
      }
      setEditorOpen(false);
      setNotice({
        tone: "ok",
        text: editingId == null ? `Added question #${data.id} to Quiz Duel.` : `Updated question #${editingId}.`,
      });
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(row: QuizQuestionRow) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/quiz-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op: "toggle", id: row.id, active: !row.active }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ tone: "err", text: data?.error || "Toggle failed." });
        return;
      }
      setItems((prev) => prev.map((it) => (it.id === row.id ? { ...it, active: !row.active } : it)));
      if (data.health) setHealth(data.health);
    } finally {
      setBusy(false);
    }
  }

  async function removeQuestion(row: QuizQuestionRow) {
    if (!window.confirm(`Delete question #${row.id} permanently?\n\n"${row.prompt}"`)) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/quiz-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op: "delete", id: row.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ tone: "err", text: data?.error || "Delete failed." });
        return;
      }
      setNotice({ tone: "ok", text: `Deleted question #${row.id}.` });
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function submitBulk(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    let parsed: any;
    try {
      parsed = JSON.parse(bulkText);
    } catch {
      setNotice({ tone: "err", text: "Invalid JSON syntax — check punctuation, commas, and quotes." });
      return;
    }
    if (!Array.isArray(parsed)) {
      setNotice({ tone: "err", text: "Bulk import expects a top-level JSON array [ ... ]." });
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/admin/quiz-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op: "bulk", items: parsed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ tone: "err", text: data?.error || "Bulk import failed." });
        return;
      }
      const parts = [`Imported ${data.inserted} new question${data.inserted === 1 ? "" : "s"}`];
      if (data.duplicateCount) parts.push(`${data.duplicateCount} duplicate${data.duplicateCount === 1 ? "" : "s"} skipped`);
      if (data.invalidCount) parts.push(`${data.invalidCount} invalid skipped`);
      setNotice({ tone: data.inserted > 0 ? "ok" : "err", text: parts.join(" · ") + "." });
      if (data.inserted > 0) {
        setBulkOpen(false);
        setOffset(0);
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  const maxExhaustion = health?.topReaders?.[0];
  const categoryOptions = Array.from(
    new Set([...QUIZ_CATEGORIES, ...(health?.categories.map((c) => c.category) ?? [])])
  ).sort();

  return (
    <section className="club-card space-y-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">
            Quiz Duel Question Bank
          </h2>
          <p className="mt-0.5 text-xs text-[#93A1B3]">
            Keep the 3:00 blitz pool fresh with unique 4-option trivia &amp; emoji puzzles. Seen questions are tracked automatically per player.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setBulkOpen(true)}
            className="cursor-pointer rounded-[8px] border border-white/10 bg-[#18212C] px-3.5 py-2 text-xs font-bold text-[#93A1B3] hover:border-[#10382b]/50 hover:text-[#2EC5FF]"
          >
            Bulk JSON import
          </button>
          <button
            type="button"
            onClick={openNew}
            className="cursor-pointer rounded-[8px] bg-[#18212C] px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#1a5240]"
          >
            + Add question
          </button>
        </div>
      </div>

      {/* Bank health metrics */}
      {health && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-[8px] border border-white/10 bg-[#18212C] p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#93A1B3]">Active playable</p>
            <p className="mt-1 font-data text-[28px] font-bold text-[#F5F7FA]">{health.playable}</p>
            <p className="text-[11px] text-[#93A1B3]">{health.inactive} paused · {health.total} total</p>
          </div>
          <div className="rounded-[8px] border border-white/10 bg-[#18212C] p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#93A1B3]">Categories</p>
            <p className="mt-1 font-data text-[28px] font-bold text-[#F5F7FA]">{health.categories.length}</p>
            <p className="text-[11px] text-[#93A1B3]">All 4-option verified</p>
          </div>
          <div className="rounded-[8px] border border-white/10 bg-[#18212C] p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#93A1B3]">Unique views</p>
            <p className="mt-1 font-data text-[28px] font-bold text-[#F5F7FA]">{health.totalViews}</p>
            <p className="text-[11px] text-[#93A1B3]">{health.trackedPlayers} human players</p>
          </div>
          <div className="rounded-[8px] border border-white/10 bg-[#18212C] p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#93A1B3]">Top exhaustion</p>
            <p className="mt-1 font-data text-[28px] font-bold text-[#F5F7FA]">
              {maxExhaustion ? `${maxExhaustion.pct}%` : "0%"}
            </p>
            <p className="truncate text-[11px] text-[#93A1B3]">
              {maxExhaustion ? `${maxExhaustion.name} (${maxExhaustion.seenCount}/${health.playable})` : "Fresh for everyone"}
            </p>
          </div>
        </div>
      )}

      {/* Quick category chips */}
      {health && health.categories.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setCategory("");
              setOffset(0);
            }}
            className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
              category === ""
                ? "border-[#10382b] bg-[#18212C] text-white"
                : "border-white/10 bg-[#121821] text-[#93A1B3] hover:border-white/20"
            }`}
          >
            All ({health.active})
          </button>
          {health.categories.map((c) => (
            <button
              key={c.category}
              type="button"
              onClick={() => {
                setCategory(category === c.category ? "" : c.category);
                setOffset(0);
              }}
              className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                category === c.category
                  ? "border-[#10382b] bg-[#18212C] text-white"
                  : "border-white/10 bg-[#18212C] text-[#93A1B3] hover:border-[#10382b]/40"
              }`}
            >
              {c.category} ({c.active})
            </button>
          ))}
        </div>
      )}

      {/* Search + status controls */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setOffset(0);
          }}
          placeholder="Search prompt, answer, or category…"
          className={`${INPUT_CLS} min-w-[200px] flex-1`}
        />
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as any);
            setOffset(0);
          }}
          className="rounded-[8px] border border-white/10 bg-[#18212C] px-3 py-2 text-xs font-bold text-[#93A1B3]"
        >
          <option value="all">All statuses</option>
          <option value="active">Active only</option>
          <option value="inactive">Paused only</option>
        </select>
      </div>

      {notice && (
        <div
          className={`rounded-[8px] border px-3.5 py-2 text-xs font-semibold ${
            notice.tone === "ok"
              ? "border-[#2EC5FF]/40 bg-[#2EC5FF]/10 text-[#2EC5FF]"
              : "border-rose-400/40 bg-rose-500/10 text-rose-300"
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Question list */}
      {loading ? (
        <p className="py-6 text-center text-xs text-[#93A1B3]">Loading questions…</p>
      ) : items.length === 0 ? (
        <p className="py-6 text-center text-xs text-[#93A1B3]">No questions match the current filter.</p>
      ) : (
        <div className="divide-y divide-white/[0.06] rounded-[8px] border border-white/10">
          {items.map((row) => (
            <div
              key={row.id}
              className={`flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:justify-between ${
                row.active ? "bg-[#121821]" : "bg-[#18212C]/80 opacity-75"
              }`}
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider">
                  <span className="font-mono text-[#93A1B3]">#{row.id}</span>
                  <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[#2EC5FF]">{row.category}</span>
                  {row.kind === "emoji" && (
                    <span className="rounded bg-[#121821] px-1.5 py-0.5 text-[#93A1B3]">Emoji</span>
                  )}
                  <span className="rounded bg-[#121821] px-1.5 py-0.5 text-[#93A1B3]">
                    {row.difficulty === 3 ? "Hard" : row.difficulty === 2 ? "Med" : "Easy"}
                  </span>
                  <span className="text-[#93A1B3]">Seen {row.seenCount}×</span>
                  {!row.active && (
                    <span className="rounded bg-amber-300/10 px-1.5 py-0.5 text-amber-200">Paused</span>
                  )}
                </div>
                <p className={`text-sm font-semibold text-[#F5F7FA] ${row.kind === "emoji" ? "text-lg tracking-wider" : ""}`}>
                  {row.prompt}
                </p>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {row.options.map((opt, idx) => {
                    const isAns = opt.trim().toLowerCase() === row.answer.trim().toLowerCase();
                    return (
                      <span
                        key={idx}
                        className={`rounded-lg border px-2 py-0.5 ${
                          isAns
                            ? "border-[#2EC5FF]/40 bg-[#2EC5FF]/10 font-bold text-[#2EC5FF]"
                            : "border-white/10 bg-[#18212C] text-[#93A1B3]"
                        }`}
                      >
                        {["A", "B", "C", "D"][idx]}: {opt}
                      </span>
                    );
                  })}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-center">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void toggleActive(row)}
                  className="cursor-pointer rounded-lg border border-white/10 bg-[#18212C] px-2.5 py-1 text-[11px] font-bold text-[#93A1B3] hover:border-[#10382b]/40"
                >
                  {row.active ? "Pause" : "Activate"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => openEdit(row)}
                  className="cursor-pointer rounded-lg border border-white/10 bg-[#121821] px-2.5 py-1 text-[11px] font-bold text-[#93A1B3] hover:border-white/20"
                >
                  Edit
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void removeQuestion(row)}
                  className="cursor-pointer rounded-lg border border-rose-400/40 bg-rose-500/10 px-2.5 py-1 text-[11px] font-bold text-rose-300 hover:bg-[#eccfc6]"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      <div className="flex items-center justify-between text-xs text-[#93A1B3]">
        <span>
          Showing {filteredTotal === 0 ? 0 : offset + 1}–{Math.min(offset + PAGE_SIZE, filteredTotal)} of {filteredTotal}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={offset === 0 || loading}
            onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
            className="cursor-pointer rounded-lg border border-white/10 bg-[#121821] px-3 py-1 font-bold text-[#93A1B3] disabled:opacity-40"
          >
            Prev
          </button>
          <button
            type="button"
            disabled={offset + PAGE_SIZE >= filteredTotal || loading}
            onClick={() => setOffset((o) => o + PAGE_SIZE)}
            className="cursor-pointer rounded-lg border border-white/10 bg-[#121821] px-3 py-1 font-bold text-[#93A1B3] disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

      {/* Add / Edit modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-[#14171c]/60 p-4 backdrop-blur-xs"
          onClick={() => setEditorOpen(false)}
        >
          <form
            onSubmit={saveQuestion}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg space-y-4 rounded-[8px] border border-white/10 bg-[#121821] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#e7e1d3] pb-3">
              <h3 className="font-display text-[20px] leading-none text-[#F5F7FA]">
                {editingId == null ? "Add Quiz Question" : `Edit Question #${editingId}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="cursor-pointer rounded-lg px-2 py-1 text-xs font-bold text-[#93A1B3] hover:bg-[#121821]"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <label className="col-span-3 block sm:col-span-1">
                <span className="mb-1 block text-[11px] font-bold text-[#93A1B3]">Category</span>
                <select
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value)}
                  className={INPUT_CLS}
                >
                  {categoryOptions.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-[#93A1B3]">Type</span>
                <select
                  value={formKind}
                  onChange={(e) => setFormKind(e.target.value as "mcq" | "emoji")}
                  className={INPUT_CLS}
                >
                  <option value="mcq">Trivia MCQ</option>
                  <option value="emoji">Emoji puzzle</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-[#93A1B3]">Difficulty</span>
                <select
                  value={formDifficulty}
                  onChange={(e) => setFormDifficulty(Number(e.target.value) as 1 | 2 | 3)}
                  className={INPUT_CLS}
                >
                  <option value={1}>Easy</option>
                  <option value={2}>Medium</option>
                  <option value={3}>Hard</option>
                </select>
              </label>
            </div>

            <label className="block">
              <span className="mb-1 block text-[11px] font-bold text-[#93A1B3]">
                {formKind === "emoji" ? "Emoji clues (avoid flag emojis)" : "Question prompt"}
              </span>
              <textarea
                rows={2}
                required
                value={formPrompt}
                onChange={(e) => setFormPrompt(e.target.value)}
                placeholder={formKind === "emoji" ? "🎸 ⚡ 🎤 🇬... (no country flags)" : "What is the capital of…?"}
                className={INPUT_CLS}
              />
            </label>

            <div className="space-y-2">
              <span className="block text-[11px] font-bold text-[#93A1B3]">
                Four options (select the circle for the correct answer)
              </span>
              {formOptions.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="correct_idx"
                    checked={formCorrectIdx === idx}
                    onChange={() => setFormCorrectIdx(idx)}
                    aria-label={`Mark option ${["A", "B", "C", "D"][idx]} as correct`}
                    className="h-4 w-4 accent-[#2EC5FF]"
                  />
                  <span className="w-5 text-xs font-black text-[#93A1B3]">{["A", "B", "C", "D"][idx]}</span>
                  <input
                    type="text"
                    required
                    value={opt}
                    onChange={(e) => {
                      const next = [...formOptions] as [string, string, string, string];
                      next[idx] = e.target.value;
                      setFormOptions(next);
                    }}
                    placeholder={`Option ${["A", "B", "C", "D"][idx]}`}
                    className={INPUT_CLS}
                  />
                </div>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-[#93A1B3]">
              <input
                type="checkbox"
                checked={formActive}
                onChange={(e) => setFormActive(e.target.checked)}
                className="h-4 w-4 accent-[#2EC5FF]"
              />
              Active (eligible to appear in matches immediately)
            </label>

            <div className="flex justify-end gap-2 border-t border-[#e7e1d3] pt-3">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="cursor-pointer rounded-[8px] border border-white/10 px-4 py-2 text-xs font-bold text-[#93A1B3]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="cursor-pointer rounded-[8px] bg-[#18212C] px-4 py-2 text-xs font-bold text-white hover:bg-[#1a5240] disabled:opacity-50"
              >
                {busy ? "Saving…" : editingId == null ? "Create question" : "Save changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk JSON import modal */}
      {bulkOpen && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-[#14171c]/60 p-4 backdrop-blur-xs"
          onClick={() => setBulkOpen(false)}
        >
          <form
            onSubmit={submitBulk}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl space-y-3 rounded-[8px] border border-white/10 bg-[#121821] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#e7e1d3] pb-3">
              <div>
                <h3 className="font-display text-[20px] leading-none text-[#F5F7FA]">Bulk JSON Import</h3>
                <p className="text-[11px] text-[#93A1B3]">
                  Paste up to 250 questions per batch. Duplicates and invalid entries are automatically skipped.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkOpen(false)}
                className="cursor-pointer rounded-lg px-2 py-1 text-xs font-bold text-[#93A1B3] hover:bg-[#121821]"
              >
                Close
              </button>
            </div>
            <textarea
              rows={12}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              className="w-full rounded-[8px] border border-white/10 bg-[#0B0F14] p-3 font-mono text-xs text-[#2EC5FF] focus:border-[#10382b] focus:outline-none"
              spellCheck={false}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBulkText(BULK_TEMPLATE)}
                className="cursor-pointer rounded-[8px] border border-white/10 px-3 py-2 text-xs font-bold text-[#93A1B3]"
              >
                Reset sample
              </button>
              <button
                type="submit"
                disabled={busy}
                className="cursor-pointer rounded-[8px] bg-[#18212C] px-4 py-2 text-xs font-bold text-white hover:bg-[#1a5240] disabled:opacity-50"
              >
                {busy ? "Importing…" : "Import batch"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
