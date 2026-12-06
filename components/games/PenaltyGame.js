"use client";
import { jsx, jsxs } from "react/jsx-runtime";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./PenaltyGame.css";
import { PenaltyScene } from "./PenaltyScene";
import {
  advance,
  createMatch,
  keeperOf,
  shooterOf,
  submitChip,
  submitDive,
  submitShot
} from "../../lib/games/penalty3d/rules";
import { shotForScenario } from "../../lib/games/penalty3d/scenario";
import {
  FREE_KICK_LEVELS,
  levelScenario,
  loadLevelStars,
  saveLevelStars,
  starsFor
} from "../../lib/games/penalty3d/scenario";
import { useSwipe } from "./useSwipe";
import { KICKS_PER_PLAYER } from "../../lib/games/penalty3d/constants";
const PLAYER_COLOURS = ["#45e58b", "#54a9ff"];
const sideLabel = (side) => side === null ? "" : `Player ${side + 1}`;
const toneFor = (outcome) => outcome === "goal" || outcome === "save" ? outcome : "miss";
const verdictText = (outcome) => outcome === "goal" ? "GOAL!" : outcome === "save" ? "SAVED!" : outcome === "blocked" ? "BLOCKED!" : "MISSED!";
function useSfx() {
  const ctxRef = useRef(null);
  return useCallback((kind) => {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      ctxRef.current ?? (ctxRef.current = new Ctx());
      const ctx = ctxRef.current;
      if (ctx.state === "suspended") void ctx.resume();
      const cfg = {
        kick: { f0: 190, f1: 60, dur: 0.16, type: "triangle" },
        goal: { f0: 420, f1: 900, dur: 0.5, type: "sawtooth" },
        save: { f0: 320, f1: 130, dur: 0.3, type: "square" },
        miss: { f0: 240, f1: 80, dur: 0.42, type: "sine" },
        whistle: { f0: 1500, f1: 1950, dur: 0.2, type: "sine" }
      };
      const { f0, f1, dur, type } = cfg[kind];
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain).connect(ctx.destination);
      osc.type = type;
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, f1), now + dur);
      gain.gain.setValueAtTime(1e-4, now);
      gain.gain.exponentialRampToValueAtTime(0.13, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(1e-4, now + dur);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch {
    }
  }, []);
}
function PenaltyGame() {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const [match, setMatch] = useState(() => createMatch({ humanKeeper: true }));
  const [mode, setMode] = useState("local");
  const [flow, setFlow] = useState("handoff-shoot");
  const [banner, setBanner] = useState(null);
  const [sound, setSound] = useState(true);
  const [power, setPower] = useState(0);
  const [night, setNight] = useState(true);
  const [level, setLevel] = useState(0);
  const [levelStars, setLevelStars] = useState(() => loadLevelStars());
  const [replaying, setReplaying] = useState(false);
  const matchRef = useRef(match);
  matchRef.current = match;
  const sfx = useSfx();
  const play = useCallback(
    (kind) => {
      if (sound) sfx(kind);
    },
    [sound, sfx]
  );
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const scene = new PenaltyScene(mount);
    sceneRef.current = scene;
    const ro = new ResizeObserver(() => scene.resize());
    ro.observe(mount);
    return () => {
      ro.disconnect();
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);
  const scenarioForLevel = useCallback(
    (index) => {
      const l = FREE_KICK_LEVELS[Math.max(0, Math.min(FREE_KICK_LEVELS.length - 1, index))];
      return levelScenario(l);
    },
    []
  );
  const startLevel = useCallback(
    (index) => {
      const wrapped = (index % FREE_KICK_LEVELS.length + FREE_KICK_LEVELS.length) % FREE_KICK_LEVELS.length;
      const fresh = createMatch({ humanKeeper: false, keeperAccuracy: 0.5, setPieces: false });
      const staged = { ...fresh, scenario: scenarioForLevel(wrapped) };
      setLevel(wrapped);
      setMatch(staged);
      setBanner(null);
      setReplaying(false);
      setFlow("shoot");
      sceneRef.current?.setScenario(staged.scenario);
      sceneRef.current?.resetForKick();
      play("whistle");
    },
    [play, scenarioForLevel]
  );
  useEffect(() => {
    saveLevelStars(levelStars);
  }, [levelStars]);
  const newMatch = useCallback(
    (nextMode) => {
      if (nextMode === "challenge") {
        setMode("challenge");
        startLevel(0);
        return;
      }
      const fresh = createMatch({
        humanKeeper: nextMode === "local",
        keeperAccuracy: 0.55
      });
      setMode(nextMode);
      setMatch(fresh);
      setBanner(null);
      setReplaying(false);
      setFlow("handoff-shoot");
      sceneRef.current?.setScenario(fresh.scenario);
      sceneRef.current?.resetForKick();
      play("whistle");
    },
    [play, startLevel]
  );
  const finishAnimation = useCallback(
    (resolved) => {
      const kick = resolved.lastKick;
      if (!kick) return;
      setBanner({ text: verdictText(kick.outcome ?? "miss"), tone: toneFor(kick.outcome) });
      sceneRef.current?.showResult(kick.outcome ?? "miss", kick.flight?.crossing ?? null);
      play(kick.outcome === "blocked" ? "save" : kick.outcome);
      if (mode === "challenge") {
        const stars = starsFor(
          FREE_KICK_LEVELS[level],
          kick.flight?.crossing ?? null,
          kick.outcome ?? "miss"
        );
        const id = FREE_KICK_LEVELS[level].id;
        setLevelStars((prev) => ({ ...prev, [id]: Math.max(prev[id] ?? 0, stars) }));
      }
      if (resolved.phase === "over") {
        setFlow("over");
        setBanner({
          text: resolved.winner === null ? "No winner" : `${sideLabel(resolved.winner)} wins`,
          tone: "win"
        });
      } else {
        setFlow("result");
      }
    },
    [level, mode, play]
  );
  const animateFlight = useCallback(
    (resolved) => {
      const kick = resolved.lastKick;
      setFlow("flight");
      setBanner(null);
      sceneRef.current?.strike(
        kick?.flight?.samples ?? [],
        kick?.flight?.time ?? 0.6,
        resolved.dive ?? { x: 0, y: 1.85, commitment: 0 },
        kick?.outcome ?? "goal",
        () => finishAnimation(resolved)
      );
    },
    [finishAnimation]
  );
  const doShoot = useCallback(
    (gesture, size) => {
      const current = matchRef.current;
      if (current.phase !== "shoot") return;
      const input = { ...gesture, viewportH: size.h, viewportW: size.w };
      sceneRef.current?.setPreview(null);
      setPower(0);
      play("kick");
      const next = submitShot(current, input);
      setMatch(next);
      if (next.phase === "keep") {
        setFlow("handoff-keep");
        return;
      }
      animateFlight(next);
    },
    [animateFlight, play]
  );
  const doChip = useCallback(() => {
    const current = matchRef.current;
    if (current.phase !== "shoot") return;
    sceneRef.current?.setPreview(null);
    setPower(0.35);
    play("kick");
    const next = submitChip(current);
    setMatch(next);
    if (next.phase === "keep") {
      setFlow("handoff-keep");
      return;
    }
    animateFlight(next);
  }, [animateFlight, play]);
  const doReplay = useCallback(() => {
    const kick = matchRef.current.lastKick;
    if (!kick?.flight?.samples?.length) return;
    setReplaying(true);
    sceneRef.current?.replay(
      kick.flight.samples,
      Math.min(1.6, Math.max(0.6, kick.flight.time * 1.9)),
      () => setReplaying(false)
    );
    window.setTimeout(() => {
      setReplaying(false);
      if (kick.flight) sceneRef.current?.showResult(kick.outcome ?? "miss", kick.flight.crossing ?? null);
    }, Math.min(1.6, Math.max(0.6, kick.flight.time * 1.9)) * 1e3 + 800);
  }, []);
  const doDive = useCallback(
    (gesture, size) => {
      const current = matchRef.current;
      if (current.phase !== "keep") return;
      play("kick");
      const next = submitDive(current, { ...gesture, viewportH: size.h, viewportW: size.w });
      setMatch(next);
      animateFlight(next);
    },
    [animateFlight, play]
  );
  const canShoot = flow === "shoot";
  const canDive = flow === "keep";
  const swipe = useSwipe(
    mountRef,
    (gesture, size) => {
      if (canShoot) doShoot(gesture, size);
      else if (canDive) doDive(gesture, size);
    },
    (dx, dy) => {
      const el = mountRef.current;
      if (!el) return;
      const input = {
        dx,
        dy,
        durationMs: 200,
        viewportH: el.clientHeight,
        viewportW: el.clientWidth
      };
      if (canShoot) {
        sceneRef.current?.setPreview(shotForScenario(matchRef.current.scenario, input));
        const len = Math.hypot(dx / (el.clientWidth * 0.42 || 1), dy / el.clientHeight);
        setPower(Math.min(1, len));
      }
    },
    canShoot || canDive
  );
  useEffect(() => {
    const onKey = (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === "c") doChip();
      else if (k === "r" && matchRef.current.phase === "result") doReplay();
      else if (k === "n") setNight((n) => !n);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doChip, doReplay]);
  useEffect(() => {
    sceneRef.current?.setNight(night);
  }, [night]);
  const shooter = flow === "handoff-shoot" ? shooterOf(match) : match.phase === "shoot" ? shooterOf(match) : null;
  const keeper = match.phase === "keep" ? keeperOf(match) : null;
  const { message, hint } = useMemo(() => {
    switch (flow) {
      case "handoff-shoot":
        return {
          message: `${sideLabel(shooterOf(match))} steps up \xB7 ${sideLabel(keeperOf(match))} keeps`,
          hint: mode === "local" ? "Pass the device to the shooter, then tap start" : "You take every kick"
        };
      case "shoot": {
        const sc = match.scenario;
        const where = sc.kind === "freekick" ? `Free kick \xB7 ${Math.round(sc.distance)} m \xB7 ${Math.round(sc.angle)}\xB0` : "Penalty";
        return {
          message: mode === "challenge" ? `Level ${level + 1} \xB7 ${FREE_KICK_LEVELS[level].name}` : `Kicking: ${sideLabel(shooter)}`,
          hint: sc.kind === "freekick" ? `${where} \xB7 bend the swipe to curl round the wall \xB7 C = Panenka chip` : `${where} \xB7 swipe up for high, down for low \xB7 C = Panenka chip`
        };
      }
      case "handoff-keep":
        return {
          message: `${sideLabel(keeperOf(match))} to keep`,
          hint: "Shot is locked in. Pass the device to the keeper"
        };
      case "keep":
        return {
          message: `Keeping: ${sideLabel(keeper)}`,
          hint: "Swipe the way you think the ball is going \xB7 up = high dive, down = low dive"
        };
      case "flight":
        return { message: "Ball in flight\u2026", hint: "Watch the keeper" };
      case "result":
        return {
          message: "Tap continue",
          hint: mode === "challenge" ? "R or Replay to watch it again" : "R or Replay to watch it again"
        };
      default:
        return { message: "Full time", hint: match.reason || "Shootout complete" };
    }
  }, [flow, keeper, match, mode, shooter]);
  const primaryAction = useMemo(() => {
    switch (flow) {
      case "handoff-shoot":
        return { label: "Start kick", run: () => {
          setBanner(null);
          setFlow("shoot");
          play("whistle");
        } };
      case "handoff-keep":
        return { label: "I'm the keeper", run: () => {
          setFlow("keep");
          play("whistle");
        } };
      case "result":
        if (mode === "challenge") {
          return { label: "Next level", run: () => startLevel(level + 1) };
        }
        return {
          label: "Continue",
          run: () => {
            const next = advance(matchRef.current);
            setMatch(next);
            setBanner(null);
            if (next.phase === "over") {
              setFlow("over");
            } else {
              sceneRef.current?.resetForKick();
              setFlow("handoff-shoot");
            }
          }
        };
      case "over":
        return { label: "Rematch", run: () => newMatch(mode) };
      default:
        return null;
    }
  }, [flow, mode, newMatch, play]);
  const scoreboard = useMemo(
    () => [0, 1].map((i) => {
      const side = i;
      return {
        remaining: Math.max(0, KICKS_PER_PLAYER - match.kicksTaken[side]),
        marks: match.kicks.filter((k) => k.shooter === side).map((k) => k.outcome === "goal" ? "\u25CF" : "\u25CB").join("")
      };
    }),
    [match.kicks, match.kicksTaken]
  );
  const activeSide = match.phase === "shoot" ? shooterOf(match) : match.phase === "keep" ? keeperOf(match) : null;
  return /* @__PURE__ */ jsxs("div", { className: "penalty-game", children: [
    /* @__PURE__ */ jsxs("header", { className: "game-header", children: [
      /* @__PURE__ */ jsxs("div", { className: "brand", children: [
        /* @__PURE__ */ jsx("h2", { children: "PENALTY DUEL" }),
        /* @__PURE__ */ jsx("span", { className: "mode-chip", children: mode === "local" ? "Local 2P \xB7 hot seat" : mode === "challenge" ? "Free kick challenge" : "You vs AI keeper" })
      ] }),
      /* @__PURE__ */ jsx("div", { className: `game-score ${mode === "challenge" ? "hidden" : ""}`, children: [0, 1].map((i) => /* @__PURE__ */ jsxs(React.Fragment, { children: [
        i === 1 && /* @__PURE__ */ jsx("span", { className: "vs", children: "VS" }),
        /* @__PURE__ */ jsxs(
          "div",
          {
            className: `score-side ${activeSide === i ? "active" : ""}`,
            style: { "--accent": PLAYER_COLOURS[i] },
            children: [
              /* @__PURE__ */ jsxs("small", { children: [
                "PLAYER ",
                i + 1
              ] }),
              /* @__PURE__ */ jsx("strong", { children: match.goals[i] }),
              /* @__PURE__ */ jsx("span", { className: "marks", children: scoreboard[i].marks || "\u2013" }),
              /* @__PURE__ */ jsxs("span", { className: "left", children: [
                scoreboard[i].remaining,
                " left"
              ] })
            ]
          }
        )
      ] }, i)) })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "stage", children: [
      /* @__PURE__ */ jsx("div", { className: "game-scene", ref: mountRef }),
      (canShoot || canDive) && swipe.active && /* @__PURE__ */ jsxs("div", { className: "swipe-trail", "aria-hidden": "true", children: [
        /* @__PURE__ */ jsx(
          "span",
          {
            className: "swipe-line",
            style: {
              transform: `translate(-50%, -50%) rotate(${Math.atan2(swipe.dy, swipe.dx)}rad)`,
              width: `${Math.min(280, Math.hypot(swipe.dx, swipe.dy))}px`
            }
          }
        ),
        /* @__PURE__ */ jsxs("span", { className: "swipe-power", style: { opacity: power > 0.15 ? 1 : 0.45 }, children: [
          "POWER ",
          Math.round(power * 100)
        ] })
      ] }),
      flow === "handoff-shoot" && /* @__PURE__ */ jsx("div", { className: "overlay", children: /* @__PURE__ */ jsxs("div", { className: "overlay-card", children: [
        /* @__PURE__ */ jsxs("p", { className: "eyebrow", children: [
          match.suddenDeath ? "SUDDEN DEATH" : `KICK ${match.round + 1}`,
          " \xB7 ",
          sideLabel(shooterOf(match)).toUpperCase(),
          " SHOOTS"
        ] }),
        /* @__PURE__ */ jsxs("h3", { children: [
          "Pass to ",
          /* @__PURE__ */ jsx("span", { style: { color: PLAYER_COLOURS[shooterOf(match)] }, children: sideLabel(shooterOf(match)) })
        ] }),
        /* @__PURE__ */ jsx("p", { className: "handoff-copy", children: mode === "local" ? "Shooter first: their swipe stays hidden. Then the device goes back to the keeper." : "You take every kick. The AI keeper dives as you swipe." }),
        /* @__PURE__ */ jsx("button", { className: "primary", onClick: primaryAction?.run, children: primaryAction?.label })
      ] }) }),
      flow === "handoff-keep" && /* @__PURE__ */ jsx("div", { className: "overlay", children: /* @__PURE__ */ jsxs("div", { className: "overlay-card", children: [
        /* @__PURE__ */ jsx("p", { className: "eyebrow", children: "SHOT LOCKED IN" }),
        /* @__PURE__ */ jsxs("h3", { children: [
          "Pass to ",
          /* @__PURE__ */ jsx("span", { style: { color: PLAYER_COLOURS[keeper ?? 0] }, children: sideLabel(keeperOf(match)) })
        ] }),
        /* @__PURE__ */ jsx("p", { className: "handoff-copy", children: "The keeper swipes to choose a dive. Tap when the device is in their hands." }),
        /* @__PURE__ */ jsx("button", { className: "primary", onClick: primaryAction?.run, children: primaryAction?.label })
      ] }) }),
      replaying && /* @__PURE__ */ jsx("div", { className: "replay-badge", "aria-live": "polite", children: /* @__PURE__ */ jsx("span", { children: "INSTANT REPLAY" }) }),
      banner && flow === "result" && /* @__PURE__ */ jsxs("div", { className: `banner ${banner.tone}`, role: "status", children: [
        /* @__PURE__ */ jsx("span", { children: banner.text }),
        /* @__PURE__ */ jsx("small", { children: match.lastKick?.outcome === "goal" ? "Buried it" : match.lastKick?.outcome === "save" ? "The keeper read it" : match.lastKick?.outcome === "blocked" ? "The wall held firm" : "Off target" }),
        /* @__PURE__ */ jsx("div", { className: "banner-actions", children: /* @__PURE__ */ jsx("button", { className: "ghost small", onClick: doReplay, children: "Replay" }) })
      ] }),
      flow === "over" && /* @__PURE__ */ jsx("div", { className: "overlay", children: /* @__PURE__ */ jsxs("div", { className: "overlay-card final", children: [
        /* @__PURE__ */ jsx("p", { className: "eyebrow", children: "FULL TIME" }),
        /* @__PURE__ */ jsx("h3", { style: { color: match.winner === null ? "#fff" : PLAYER_COLOURS[match.winner] }, children: match.winner === null ? "No winner" : `${sideLabel(match.winner)} wins` }),
        /* @__PURE__ */ jsxs("p", { className: "final-score", children: [
          match.goals[0],
          " \u2013 ",
          match.goals[1]
        ] }),
        /* @__PURE__ */ jsx("p", { className: "handoff-copy", children: match.reason }),
        /* @__PURE__ */ jsxs("div", { className: "overlay-actions", children: [
          /* @__PURE__ */ jsx("button", { className: "primary", onClick: () => newMatch(mode), children: "Rematch" }),
          /* @__PURE__ */ jsx("button", { className: "ghost", onClick: () => newMatch(mode === "local" ? "ai" : "local"), children: mode === "local" ? "Play vs AI" : "2 players" })
        ] })
      ] }) })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "game-controls", children: [
      /* @__PURE__ */ jsx("h3", { className: `status ${flow}`, children: message }),
      /* @__PURE__ */ jsx("p", { className: "hint", children: hint }),
      /* @__PURE__ */ jsx("div", { className: "power-meter", "aria-hidden": "true", children: /* @__PURE__ */ jsx("span", { style: { width: `${Math.round(power * 100)}%` } }) }),
      /* @__PURE__ */ jsxs("div", { className: "control-row", children: [
        primaryAction ? /* @__PURE__ */ jsx("button", { className: "primary", onClick: primaryAction.run, children: primaryAction.label }) : /* @__PURE__ */ jsx("span", { className: "swipe-prompt", children: flow === "shoot" ? "Swipe the pitch to shoot" : flow === "keep" ? "Swipe the pitch to dive" : "\u2026" }),
        flow === "shoot" && /* @__PURE__ */ jsx("button", { className: "ghost chip-btn", onClick: doChip, title: "Panenka chip (C)", children: "Panenka" }),
        /* @__PURE__ */ jsx(
          "button",
          {
            className: "ghost",
            onClick: () => setNight((n) => !n),
            "aria-pressed": night,
            title: "Day / floodlit (N)",
            children: night ? "Floodlit" : "Daylight"
          }
        ),
        /* @__PURE__ */ jsx(
          "button",
          {
            className: "ghost",
            onClick: () => newMatch(mode === "local" ? "ai" : "local"),
            children: mode === "local" ? "Play vs AI" : "2 players"
          }
        ),
        /* @__PURE__ */ jsx("button", { className: "ghost", onClick: () => newMatch("challenge"), "aria-pressed": mode === "challenge", children: "Free kicks" }),
        /* @__PURE__ */ jsx("button", { className: "ghost", onClick: () => setSound((s) => !s), "aria-pressed": sound, children: sound ? "Sound on" : "Sound off" })
      ] }),
      mode === "challenge" && /* @__PURE__ */ jsx("div", { className: "level-strip", "aria-label": "Free kick levels", children: FREE_KICK_LEVELS.map((l, i) => {
        const stars = levelStars[l.id] ?? 0;
        return /* @__PURE__ */ jsxs(
          "button",
          {
            className: `level-pill ${i === level ? "current" : ""} ${stars ? "done" : ""}`,
            onClick: () => startLevel(i),
            title: `${l.name} \xB7 ${l.distance} m \xB7 ${l.angle}\xB0`,
            children: [
              /* @__PURE__ */ jsx("b", { children: i + 1 }),
              /* @__PURE__ */ jsxs("span", { className: "stars", children: [
                "\u2605".repeat(stars),
                "\u2606".repeat(3 - stars)
              ] })
            ]
          },
          l.id
        );
      }) }),
      /* @__PURE__ */ jsxs("p", { className: "round-line", children: [
        mode === "challenge" ? `Free kick challenge \xB7 ${Object.values(levelStars).reduce((a, b) => a + b, 0)} / ${FREE_KICK_LEVELS.length * 3} stars` : match.suddenDeath ? "SUDDEN DEATH \u2014 every kick decides it" : `${KICKS_PER_PLAYER} kicks each`,
        match.lastKick ? ` \xB7 last kick: ${match.lastKick.outcome}` : ""
      ] })
    ] })
  ] });
}
export {
  PenaltyGame as default
};
