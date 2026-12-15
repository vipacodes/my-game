/**
 * Shared contracts for all first-party games.
 *
 * Every game module is SERVER-AUTHORITATIVE: clients only ever send intents
 * ("move e2-e4", "swap 12 and 13", "shoot at 32 degrees"). The server owns the
 * full state, validates the intent, mutates state, and decides the outcome.
 * That is what makes results tamper-proof without screenshots, recorders or
 * overlays.
 */

export type Seat = 0 | 1;

export interface PlayerInfo {
  userId: number;
  name: string;
  seat: Seat;
}

export interface GameResult {
  /** Winning seat, or null for a draw / no result yet. */
  winner: Seat | null;
  reason: string;
}

export interface GameModule<C = any, S = any> {
  slug: string;
  name: string;
  /** Short genre-signalling descriptor used on cards and the lobby. */
  tagline: string;
  /**
   * Optional hard catalogue placeholder for a module that is not playable in
   * code yet. Per-game "coming soon" is normally controlled by the owner in
   * admin settings (lib/settings.ts) without touching the module.
   */
  unavailable?: string;
  maxPlayers: number;
  /** Default player-configurable options surfaced in the create-room form. */
  defaults: C;
  /** Build the opening state. `seed` guarantees identical openings for both seats. */
  init(seed: number, config: C): S;
  /** Validate + apply a player intent. Throw to reject the intent. */
  action(state: S, seat: Seat, actor: PlayerInfo, payload: any, nowMs?: number): void;
  /** Advance time-based state (clocks, round timers). Called on every poll. */
  tick?(state: S, nowMs: number): void;
  /** True once the match has a settled outcome. */
  isFinished(state: S): boolean;
  result(state: S): GameResult;
  /** Short human-readable line for the result banner. */
  summary(state: S): string;
  /** Per-seat public info the client needs to render (never hidden information it shouldn't see). */
  view?(state: S, seat: Seat, nowMs: number): any;
}

/** Deterministic 32-bit PRNG (mulberry32) - identical output for identical seeds. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return function next(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Derive a fresh random seed from the server. */
export function newSeed(): number {
  return (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
}

export function seatOf(players: { userId: number; seat: Seat }[], userId: number): Seat | null {
  const p = players.find((x) => x.userId === userId);
  return p ? p.seat : null;
}
