/**
 * Procedural game sound - zero audio assets, zero licensing. Every effect is
 * a short synthesized tone/noise burst via Web Audio. Users can toggle sound
 * off; the preference persists in localStorage.
 */

const KEY = "tp_sound";
let ctx: AudioContext | null = null;
let sharedNoise: AudioBuffer | null = null;
let resumeTask: Promise<void> | null = null;

function audioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx || ctx.state === "closed") {
    try {
      const legacyWindow = window as Window & { webkitAudioContext?: typeof AudioContext };
      const Ctor = window.AudioContext ?? legacyWindow.webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
      sharedNoise = null;
    } catch {
      return null;
    }
  }
  return ctx;
}

function resumeAudioContext(c: AudioContext): Promise<void> | null {
  if (c.state === "running") return Promise.resolve();
  if (!resumeTask) {
    try {
      resumeTask = c.resume().catch(() => {}).finally(() => {
        resumeTask = null;
      });
    } catch {
      return null;
    }
  }
  return resumeTask;
}

/** Call from a user gesture so later opponent-move sounds can play immediately. */
export function unlockSound() {
  if (!soundEnabled()) return;
  const c = audioContext();
  if (c && c.state !== "running") resumeAudioContext(c);
}

function withAudioContext(play: (c: AudioContext) => void) {
  if (!soundEnabled()) return;
  const c = audioContext();
  if (!c || c.state === "closed") return;
  // Kick off resume, but schedule the sound now. Web Audio queues source nodes
  // against currentTime while suspended, so a tap doesn't wait on the async
  // resume promise (the old wait made capture sounds land noticeably late).
  if (c.state !== "running") resumeAudioContext(c);
  try {
    play(c);
  } catch {
    /* audio is best-effort */
  }
}

export function soundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const stored = window.localStorage.getItem(KEY);
    if (stored) return stored !== "off";
  } catch {
    /* fall through to the cookie */
  }
  try {
    const m = document.cookie.match(/(?:^|; )nuzek_prefs=([^;]*)/);
    if (m) {
      const prefs = JSON.parse(decodeURIComponent(m[1]));
      if (typeof prefs?.sound === "boolean") return prefs.sound;
    }
  } catch {
    /* ignore */
  }
  return true;
}

export function setSoundEnabled(on: boolean) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* private mode - ignore */
  }
  try {
    const m = document.cookie.match(/(?:^|; )nuzek_prefs=([^;]*)/);
    const prefs = m ? JSON.parse(decodeURIComponent(m[1])) : {};
    document.cookie = `nuzek_prefs=${encodeURIComponent(JSON.stringify({ ...prefs, sound: on }))}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    /* ignore */
  }
}

interface ToneOpts {
  type?: OscillatorType;
  gain?: number;
  delay?: number;
  slide?: number;
}

function tone(freq: number, durMs: number, opts: ToneOpts = {}) {
  withAudioContext((c) => {
    const t0 = c.currentTime + (opts.delay ?? 0) / 1000;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = opts.type ?? "sine";
    o.frequency.setValueAtTime(freq, t0);
    if (opts.slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, opts.slide), t0 + durMs / 1000);
    const vol = opts.gain ?? 0.1;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + durMs / 1000);
    o.connect(g);
    g.connect(c.destination);
    o.start(t0);
    o.stop(t0 + durMs / 1000 + 0.03);
  });
}

/**
 * Filtered noise from ONE cached 1s white-noise buffer per AudioContext — rapid
 * match-3 cascades allocate no fresh AudioBuffers on the main thread.
 */
function filteredNoise(
  durMs: number,
  gain = 0.08,
  delay = 0,
  filterType: BiquadFilterType = "lowpass",
  freq = 9000,
  endFreq?: number
) {
  withAudioContext((c) => {
    if (!sharedNoise) {
      const len = Math.floor(c.sampleRate);
      sharedNoise = c.createBuffer(1, len, c.sampleRate);
      const data = sharedNoise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    const dur = Math.max(0.015, durMs / 1000);
    const t0 = c.currentTime + delay / 1000;
    const src = c.createBufferSource();
    src.buffer = sharedNoise;
    const filter = c.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t0);
    if (endFreq) filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + Math.min(0.012, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(c.destination);
    const maxOffset = Math.max(0, sharedNoise.duration - dur - 0.01);
    src.start(t0, Math.random() * maxOffset, dur + 0.01);
  });
}

function noise(durMs: number, gain = 0.08, delay = 0) {
  filteredNoise(durMs, gain, delay);
}

/** Pentatonic crinkle ladder: every cascade step climbs in pitch like MatchThreeGame. */
const POP_SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];

/** A short, non-tonal wooden tick built from a filtered transient and decaying resonances. */
function woodTap() {
  withAudioContext((c) => {
    const t0 = c.currentTime + 0.002;
    const variation = 0.96 + Math.random() * 0.08;

    const len = Math.max(1, Math.floor(c.sampleRate * 0.022));
    const buffer = c.createBuffer(1, len, c.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const envelope = Math.exp(-i / (len * 0.18));
      samples[i] = (Math.random() * 2 - 1) * envelope;
    }
    const transient = c.createBufferSource();
    transient.buffer = buffer;
    const high = c.createBiquadFilter();
    high.type = "highpass";
    high.frequency.setValueAtTime(150, t0);
    const low = c.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.setValueAtTime(1850, t0);
    const clickGain = c.createGain();
    clickGain.gain.setValueAtTime(0.0001, t0);
    clickGain.gain.exponentialRampToValueAtTime(0.038, t0 + 0.0015);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.021);
    transient.connect(high);
    high.connect(low);
    low.connect(clickGain);
    clickGain.connect(c.destination);
    transient.start(t0);
    transient.stop(t0 + 0.024);

    const modes: [number, number, number][] = [
      [178 * variation, 0.068, 0.095],
      [294 * variation, 0.031, 0.068],
      [462 * variation, 0.012, 0.043],
    ];
    for (const [frequency, volume, decay] of modes) {
      const oscillator = c.createOscillator();
      const body = c.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, t0);
      oscillator.frequency.exponentialRampToValueAtTime(frequency * 0.975, t0 + decay);
      body.gain.setValueAtTime(0.0001, t0);
      body.gain.exponentialRampToValueAtTime(volume, t0 + 0.002);
      body.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
      oscillator.connect(body);
      body.connect(c.destination);
      oscillator.start(t0);
      oscillator.stop(t0 + decay + 0.01);
    }
  });
}

export const sfx = {
  tap: () => tone(700, 45, { type: "triangle", gain: 0.05 }),
  select: () => tone(520, 60, { gain: 0.07 }),
  move: () => tone(300, 70, { type: "triangle", gain: 0.13, slide: 210 }),
  capture: () => {
    tone(190, 110, { type: "square", gain: 0.09, slide: 120 });
    noise(70, 0.07);
  },
  // A dry wood-on-wood tick for quiet chess moves; capture and invalid sounds
  // deliberately keep their separate, more forceful/error signatures.
  chessMove: () => woodTap(),
  chessCapture: () => {
    noise(52, 0.085);
    tone(175, 84, { type: "triangle", gain: 0.11, slide: 92 });
    tone(112, 48, { gain: 0.035, delay: 18 });
  },
  check: () => {
    tone(880, 80, { type: "square", gain: 0.06 });
    tone(880, 80, { type: "square", gain: 0.06, delay: 130 });
  },
  invalid: () => tone(150, 150, { type: "sawtooth", gain: 0.06, slide: 105 }),
  swap: () => {
    filteredNoise(65, 0.032, 0, "bandpass", 1500, 2600);
    tone(430, 55, { gain: 0.05, slide: 555 });
  },
  pop: (combo = 0) => {
    const idx = Math.min(POP_SCALE.length - 1, Math.max(0, Math.floor(combo)));
    const f = POP_SCALE[idx];
    tone(f, 105, { type: "triangle", gain: 0.1, slide: f * 1.35 });
    tone(f * 2, 75, { type: "sine", gain: 0.045, delay: 8, slide: f * 2.2 });
    filteredNoise(44, 0.05, 0, "bandpass", 2300 + idx * 220, 1400);
  },
  /** Match-3 feel kit (synthesized; zero external audio assets). */
  swapBack: () => {
    tone(260, 85, { type: "triangle", gain: 0.065, slide: 175 });
    tone(175, 75, { type: "sine", gain: 0.05, delay: 80, slide: 135 });
  },
  land: () => tone(145, 40, { type: "sine", gain: 0.03, slide: 98 }),
  rocket: () => {
    filteredNoise(165, 0.075, 0, "bandpass", 2200, 480);
    tone(760, 145, { type: "sawtooth", gain: 0.035, slide: 210 });
  },
  bomb: () => {
    tone(150, 215, { type: "sine", gain: 0.16, slide: 42 });
    tone(86, 165, { type: "triangle", gain: 0.075, delay: 10, slide: 44 });
    filteredNoise(190, 0.13, 0, "lowpass", 950, 140);
  },
  prism: () => {
    [880, 1174.66, 1567.98, 2093].forEach((f, i) => tone(f, 115, { delay: i * 30, type: "triangle", gain: 0.055 }));
    filteredNoise(160, 0.045, 0, "highpass", 3600);
  },
  propeller: () => {
    [0, 45, 90].forEach((d, i) => tone(390 + i * 75, 42, { delay: d, type: "square", gain: 0.032, slide: 540 + i * 75 }));
    filteredNoise(135, 0.04, 0, "bandpass", 1500, 2400);
  },
  special: () => {
    tone(783.99, 95, { type: "triangle", gain: 0.07 });
    tone(1174.66, 140, { type: "triangle", gain: 0.07, delay: 52 });
  },
  shuffle: () => {
    tone(330, 170, { type: "triangle", gain: 0.06, slide: 760 });
    filteredNoise(160, 0.04, 0, "bandpass", 1100, 2600);
  },
  correct: () => [660, 880, 1105].forEach((f, i) => tone(f, 95, { delay: i * 75, gain: 0.08 })),
  wrong: () => tone(320, 130, { type: "sawtooth", gain: 0.06, slide: 175 }),
  opponentScore: () => {
    tone(420, 80, { type: "triangle", gain: 0.06, slide: 310 });
    tone(290, 95, { type: "triangle", gain: 0.05, delay: 75 });
  },
  bothFailed: () => {
    tone(260, 110, { type: "sawtooth", gain: 0.045, slide: 190 });
    tone(190, 140, { type: "sawtooth", gain: 0.045, delay: 95, slide: 145 });
  },
  countdownTick: () => tone(520, 75, { type: "triangle", gain: 0.06 }),
  matchGo: () => [587, 880, 1175].forEach((f, i) => tone(f, 110, { delay: i * 55, gain: 0.08, type: "triangle" })),
  clockTick: () => tone(860, 35, { type: "sine", gain: 0.035 }),
  suddenDeath: () => [440, 554, 659, 880].forEach((f, i) => tone(f, 120, { delay: i * 65, gain: 0.075, type: "sawtooth" })),
  shot: () => {
    noise(55, 0.11);
    tone(230, 60, { type: "triangle", gain: 0.09, slide: 140 });
  },
  pocket: () => {
    tone(240, 130, { gain: 0.11, slide: 85 });
    noise(90, 0.05, 60);
  },
  poolCueHit: (power = 0.5) => {
    const p = Math.max(0.12, Math.min(1, power));
    withAudioContext((c) => {
      const t0 = c.currentTime + 0.001;
      // Crisp chalked-leather tip transient
      const len = Math.max(1, Math.floor(c.sampleRate * 0.026));
      const buf = c.createBuffer(1, len, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.16));
      }
      const src = c.createBufferSource();
      src.buffer = buf;
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(1100 + p * 900, t0);
      bp.Q.setValueAtTime(1.1, t0);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.06 + p * 0.14, t0 + 0.0015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.025);
      src.connect(bp);
      bp.connect(g);
      g.connect(c.destination);
      src.start(t0);
      src.stop(t0 + 0.028);

      // Subtle woody shaft body resonance
      const osc = c.createOscillator();
      const bg = c.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(210 + p * 120, t0);
      osc.frequency.exponentialRampToValueAtTime(105, t0 + 0.055);
      bg.gain.setValueAtTime(0.0001, t0);
      bg.gain.exponentialRampToValueAtTime(0.04 + p * 0.075, t0 + 0.002);
      bg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.055);
      osc.connect(bg);
      bg.connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + 0.06);
    });
  },
  poolClack: (intensity = 0.6) => {
    const k = Math.max(0.08, Math.min(1, intensity));
    withAudioContext((c) => {
      const t0 = c.currentTime + 0.001;
      const jitter = 0.94 + Math.random() * 0.12;
      // Short phenolic resin impulse burst
      const len = Math.max(1, Math.floor(c.sampleRate * 0.014));
      const buf = c.createBuffer(1, len, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.14));
      }
      const src = c.createBufferSource();
      src.buffer = buf;
      const hp = c.createBiquadFilter();
      hp.type = "bandpass";
      hp.frequency.setValueAtTime(2800 * jitter, t0);
      hp.Q.setValueAtTime(1.8, t0);
      const ng = c.createGain();
      ng.gain.setValueAtTime(0.0001, t0);
      ng.gain.exponentialRampToValueAtTime(0.015 + k * 0.13, t0 + 0.0008);
      ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.013);
      src.connect(hp);
      hp.connect(ng);
      ng.connect(c.destination);
      src.start(t0);
      src.stop(t0 + 0.016);

      // Twin resin modal clicks (gives authentic ivory/Aramith snap)
      for (const [freq, ratio, decay] of [
        [2180 * jitter, 0.065, 0.022],
        [3740 * jitter, 0.042, 0.016],
      ] as const) {
        const osc = c.createOscillator();
        const og = c.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t0);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.92, t0 + decay);
        og.gain.setValueAtTime(0.0001, t0);
        og.gain.exponentialRampToValueAtTime(0.008 + k * ratio, t0 + 0.0007);
        og.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
        osc.connect(og);
        og.connect(c.destination);
        osc.start(t0);
        osc.stop(t0 + decay + 0.005);
      }
    });
  },
  poolCushion: (intensity = 0.5) => {
    const k = Math.max(0.08, Math.min(1, intensity));
    withAudioContext((c) => {
      const t0 = c.currentTime + 0.001;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(132 + k * 34, t0);
      osc.frequency.exponentialRampToValueAtTime(58, t0 + 0.075);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.018 + k * 0.095, t0 + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.078);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + 0.085);
    });
  },
  poolPocket: () => {
    // Soft cup rattle + muffled drop into the return chute
    tone(195, 110, { type: "triangle", gain: 0.095, slide: 78 });
    noise(65, 0.04, 28);
    tone(145, 95, { type: "sine", gain: 0.07, delay: 95, slide: 92 });
  },
  poolFoul: () => {
    tone(310, 120, { type: "triangle", gain: 0.075, slide: 210 });
    tone(195, 165, { type: "triangle", gain: 0.065, delay: 95, slide: 135 });
  },
  poolClockTick: () => tone(920, 32, { type: "triangle", gain: 0.04 }),
  kick: () => {
    noise(65, 0.13);
    tone(150, 90, { type: "triangle", gain: 0.11, slide: 85 });
  },
  goal: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 110, { delay: i * 80, gain: 0.09, type: "triangle" })),
  saveSfx: () => {
    tone(210, 100, { type: "square", gain: 0.07, slide: 150 });
    noise(60, 0.06);
  },
  win: () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 130, { delay: i * 95, gain: 0.09 })),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 150, { delay: i * 115, gain: 0.07, type: "triangle" })),
};