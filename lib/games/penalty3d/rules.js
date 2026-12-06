import { KICKS_PER_PLAYER, SUDDEN_DEATH_ROUNDS_GUARD } from "./constants";
import {
  diveFromSwipe
} from "./keeper";
import {
  keeperAiDive,
  simulateFlight
} from "./shot";
import {
  PENALTY_SPOT,
  SHOOTOUT_ROUNDS,
  blockersFor,
  chipShot,
  shotForScenario
} from "./scenario";
function scenarioFor(state) {
  return state.scenario;
}
class IllegalMove extends Error {
}
const other = (s) => s === 0 ? 1 : 0;
const DEFAULT_SET_PIECES = true;
function setPieceList(options) {
  const cfg = options.setPieces ?? DEFAULT_SET_PIECES;
  if (cfg === false) return null;
  if (Array.isArray(cfg)) return cfg;
  return SHOOTOUT_ROUNDS;
}
function scenarioAt(options, round) {
  const list = setPieceList(options);
  if (!list || !list.length) return PENALTY_SPOT;
  return list[round % list.length];
}
function createMatch(options = {}) {
  return {
    firstShooter: options.firstShooter ?? 0,
    round: 0,
    phase: "shoot",
    kicks: [],
    shot: null,
    dive: null,
    lastOutcome: null,
    lastKick: null,
    suddenDeath: false,
    winner: null,
    reason: "",
    humanKeeper: options.humanKeeper ?? true,
    keeperAccuracy: options.keeperAccuracy ?? 0.5,
    scenario: scenarioAt(options, 0),
    setPieceList: setPieceList(options),
    kicksTaken: [0, 0],
    goals: [0, 0]
  };
}
function shooterOf(state) {
  return (state.firstShooter + state.round) % 2;
}
function keeperOf(state) {
  return other(shooterOf(state));
}
function actorOf(state) {
  if (state.phase === "shoot") return shooterOf(state);
  if (state.phase === "keep") return keeperOf(state);
  return null;
}
function remainingKicks(state, side) {
  return Math.max(0, KICKS_PER_PLAYER - state.kicksTaken[side]);
}
function submitShot(state, swipe) {
  if (state.phase !== "shoot") throw new IllegalMove(`Shooter cannot act during ${state.phase}`);
  return submitShotObject(state, shotForScenario(state.scenario, swipe));
}
function submitChip(state) {
  if (state.phase !== "shoot") throw new IllegalMove(`Shooter cannot act during ${state.phase}`);
  return submitShotObject(state, chipShot(state.scenario));
}
function submitShotObject(state, shot) {
  if (state.phase !== "shoot") throw new IllegalMove(`Shooter cannot act during ${state.phase}`);
  if (!state.humanKeeper) {
    const dive = keeperAiDive(shot, state.keeperAccuracy);
    return resolveFlight({ ...state, shot, dive, phase: "flight" });
  }
  return { ...state, shot, phase: "keep" };
}
function submitDive(state, swipe) {
  if (state.phase !== "keep") throw new IllegalMove(`Keeper cannot act during ${state.phase}`);
  if (!state.shot) throw new IllegalMove("Keeper cannot dive before the shot is struck");
  const span = Math.max(240, swipe.viewportH);
  const dive = diveFromSwipe(
    swipe.dx / span,
    -swipe.dy / span,
    Math.min(1, Math.hypot(swipe.dx, swipe.dy) / span)
  );
  return submitDiveTarget(state, dive);
}
function submitDiveTarget(state, dive) {
  if (state.phase !== "keep") throw new IllegalMove(`Keeper cannot act during ${state.phase}`);
  if (!state.shot) throw new IllegalMove("Keeper cannot dive before the shot is struck");
  return resolveFlight({ ...state, dive, phase: "flight" });
}
function resolveFlight(state) {
  if (!state.shot) throw new IllegalMove("No shot to resolve");
  const dive = state.dive ?? { x: 9, y: 9, commitment: 0 };
  const flight = simulateFlight(state.shot, dive, {
    origin: state.scenario.origin,
    blockers: blockersFor(state.scenario),
    maxSeconds: 4
  });
  const shooter = shooterOf(state);
  const kick = {
    round: state.round,
    shooter,
    outcome: flight.outcome,
    shot: state.shot,
    dive,
    flight,
    suddenDeath: state.suddenDeath
  };
  const kicks = [...state.kicks, kick];
  const kicksTaken = [...state.kicksTaken];
  kicksTaken[shooter] += 1;
  const goals = [...state.goals];
  if (flight.outcome === "goal") goals[shooter] += 1;
  const verdict = judge({ ...state, kicks, kicksTaken, goals, suddenDeath: state.suddenDeath });
  return {
    ...state,
    kicks,
    kicksTaken,
    goals,
    lastOutcome: flight.outcome,
    lastKick: kick,
    phase: verdict.winner !== null ? "over" : "result",
    suddenDeath: verdict.suddenDeath,
    winner: verdict.winner,
    reason: verdict.reason
  };
}
function advance(state) {
  if (state.phase === "over") return state;
  if (state.phase !== "result") throw new IllegalMove(`Cannot advance during ${state.phase}`);
  const round = state.round + 1;
  if (round > KICKS_PER_PLAYER * 2 + SUDDEN_DEATH_ROUNDS_GUARD) {
    return { ...state, phase: "over", winner: null, reason: "Shootout abandoned" };
  }
  return {
    ...state,
    round,
    phase: "shoot",
    shot: null,
    dive: null,
    lastOutcome: null,
    lastKick: state.lastKick,
    scenario: state.setPieceList ? state.setPieceList[round % state.setPieceList.length] : PENALTY_SPOT
  };
}
function judge(state) {
  const [a, b] = state.goals;
  const [ta, tb] = state.kicksTaken;
  const regulationDone = ta >= KICKS_PER_PLAYER && tb >= KICKS_PER_PLAYER;
  if (!regulationDone) {
    const leftA = Math.max(0, KICKS_PER_PLAYER - ta);
    const leftB = Math.max(0, KICKS_PER_PLAYER - tb);
    if (a > b + leftB) {
      return { winner: 0, reason: `Player 1 wins ${a}\u2013${b} with kicks to spare`, suddenDeath: false };
    }
    if (b > a + leftA) {
      return { winner: 1, reason: `Player 2 wins ${b}\u2013${a} with kicks to spare`, suddenDeath: false };
    }
    return { winner: null, reason: "", suddenDeath: false };
  }
  if (ta !== tb) return { winner: null, reason: "", suddenDeath: true };
  if (a !== b) {
    const w = a > b ? 0 : 1;
    const level = ta === KICKS_PER_PLAYER;
    return {
      winner: w,
      reason: level ? `Player ${w + 1} wins the shootout ${Math.max(a, b)}\u2013${Math.min(a, b)}` : `Player ${w + 1} wins in sudden death ${Math.max(a, b)}\u2013${Math.min(a, b)}`,
      suddenDeath: !level
    };
  }
  return { winner: null, reason: "", suddenDeath: true };
}
function scoreline(state) {
  return `${state.goals[0]} \u2013 ${state.goals[1]}`;
}
export {
  IllegalMove,
  actorOf,
  advance,
  createMatch,
  diveFromSwipe,
  judge,
  keeperOf,
  other,
  remainingKicks,
  resolveFlight,
  scenarioFor,
  scoreline,
  shooterOf,
  submitChip,
  submitDive,
  submitDiveTarget,
  submitShot,
  submitShotObject
};
