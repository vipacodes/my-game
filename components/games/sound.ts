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
    return window.localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundEnabled(on: boolean) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* private mode - ignore */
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