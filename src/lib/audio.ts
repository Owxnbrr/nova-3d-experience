// Generative sound for the "Son 3D" chapter: everything is synthesised with the Web Audio API,
// no audio file is downloaded. Off by default, started only by an explicit click.
//
//  pad (detuned oscillators, slow filter) ─┐
//  kick (pitch-swept sine) ────────────────┼─► EQ (low shelf, peak, high shelf) ─► master ─► analyser ─► speakers
//  plucks ─► HRTF panner (follows the orb) ─┘

import type { SoundProfile } from "@/components/three/store";

type Engine = {
  ctx: AudioContext;
  master: GainNode;
  analyser: AnalyserNode;
  data: Uint8Array<ArrayBuffer>;
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  panner: PannerNode;
  bus: GainNode;
};

const PROFILES: Record<SoundProfile, { low: number; mid: number; high: number }> = {
  studio: { low: 0, mid: 0, high: 0 },
  basses: { low: 9, mid: -2, high: -2 },
  voix: { low: -5, mid: 6, high: 3 },
};

/** A minor pentatonic over two octaves, played by the orbiting source */
const NOTES = [220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33];
const BEAT = 60 / 96;

let engine: Engine | null = null;
let scheduler = 0;
let nextTime = 0;
let step = 0;
let profile: SoundProfile = "studio";
const pending: number[] = [];

function create(): Engine | null {
  const Ctor =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  const ctx = new Ctor();

  const master = ctx.createGain();
  master.gain.value = 0;
  const low = new BiquadFilterNode(ctx, { type: "lowshelf", frequency: 160 });
  const mid = new BiquadFilterNode(ctx, { type: "peaking", frequency: 1500, Q: 0.9 });
  const high = new BiquadFilterNode(ctx, { type: "highshelf", frequency: 5000 });
  const analyser = new AnalyserNode(ctx, { fftSize: 256, smoothingTimeConstant: 0.82 });
  const bus = ctx.createGain();
  bus.connect(low).connect(mid).connect(high).connect(master).connect(analyser).connect(ctx.destination);

  // Ambient pad
  const padFilter = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 820, Q: 0.6 });
  const padGain = new GainNode(ctx, { gain: 0.11 });
  [110, 164.81, 220, 277.18].forEach((f, i) => {
    const osc = new OscillatorNode(ctx, { type: i % 2 ? "triangle" : "sine", frequency: f, detune: (i - 1.5) * 7 });
    osc.connect(padFilter);
    osc.start();
  });
  const lfo = new OscillatorNode(ctx, { frequency: 0.06 });
  const lfoDepth = new GainNode(ctx, { gain: 420 });
  lfo.connect(lfoDepth).connect(padFilter.frequency);
  lfo.start();
  padFilter.connect(padGain).connect(bus);

  // Spatial source: HRTF gives the "around your head" effect with headphones
  const panner = new PannerNode(ctx, {
    panningModel: "HRTF",
    distanceModel: "inverse",
    refDistance: 2,
    rolloffFactor: 0.7,
  });
  const spatialGain = new GainNode(ctx, { gain: 0.5 });
  panner.connect(spatialGain).connect(bus);

  document.addEventListener("visibilitychange", () => {
    if (!engine || !stateEnabled) return;
    if (document.hidden) void engine.ctx.suspend();
    else void engine.ctx.resume();
  });

  return { ctx, master, analyser, data: new Uint8Array(analyser.frequencyBinCount), low, mid, high, panner, bus };
}

let stateEnabled = false;

function kick(e: Engine, t: number) {
  const osc = new OscillatorNode(e.ctx, { type: "sine", frequency: 120 });
  const gain = new GainNode(e.ctx, { gain: 0 });
  osc.frequency.setValueAtTime(120, t);
  osc.frequency.exponentialRampToValueAtTime(42, t + 0.22);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.55, t + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
  osc.connect(gain).connect(e.bus);
  osc.start(t);
  osc.stop(t + 0.36);
}

function pluck(e: Engine, t: number, freq: number, level = 0.32, destination: AudioNode = e.panner) {
  const osc = new OscillatorNode(e.ctx, { type: "triangle", frequency: freq });
  const filter = new BiquadFilterNode(e.ctx, { type: "lowpass", frequency: freq * 6, Q: 1 });
  const gain = new GainNode(e.ctx, { gain: 0 });
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(level, t + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
  filter.frequency.exponentialRampToValueAtTime(freq * 1.2, t + 0.5);
  osc.connect(filter).connect(gain).connect(destination);
  osc.start(t);
  osc.stop(t + 0.95);
}

/** Look-ahead scheduler: keeps 200 ms of notes queued so timers never cause gaps */
function schedule() {
  const e = engine;
  if (!e) return;
  while (nextTime < e.ctx.currentTime + 0.2) {
    const beat = step % 16;
    if (beat % 4 === 0) kick(e, nextTime);
    if ([0, 3, 6, 8, 11, 14].includes(beat)) {
      const note = NOTES[(step * 5 + Math.floor(step / 16) * 3) % NOTES.length];
      pluck(e, nextTime, note);
      pending.push(nextTime);
    }
    nextTime += BEAT / 2;
    step += 1;
  }
}

function applyProfile(e: Engine) {
  const p = PROFILES[profile];
  const now = e.ctx.currentTime;
  e.low.gain.setTargetAtTime(p.low, now, 0.12);
  e.mid.gain.setTargetAtTime(p.mid, now, 0.12);
  e.high.gain.setTargetAtTime(p.high, now, 0.12);
}

export const audioSupported = () => typeof window !== "undefined" && ("AudioContext" in window || "webkitAudioContext" in window);

export async function enableSound() {
  engine ??= create();
  const e = engine;
  if (!e) return false;
  await e.ctx.resume();
  stateEnabled = true;
  applyProfile(e);
  const now = e.ctx.currentTime;
  e.master.gain.cancelScheduledValues(now);
  e.master.gain.setTargetAtTime(0.32, now, 0.35);
  nextTime = now + 0.1;
  window.clearInterval(scheduler);
  scheduler = window.setInterval(schedule, 50);
  schedule();
  return true;
}

export function disableSound() {
  stateEnabled = false;
  window.clearInterval(scheduler);
  pending.length = 0;
  const e = engine;
  if (!e) return;
  const now = e.ctx.currentTime;
  e.master.gain.cancelScheduledValues(now);
  e.master.gain.setTargetAtTime(0, now, 0.12);
  window.setTimeout(() => {
    if (!stateEnabled) void e.ctx.suspend();
  }, 700);
}

export function setSoundProfile(next: SoundProfile) {
  profile = next;
  if (engine) applyProfile(engine);
}

/** Ear = camera: position and orientation from its world matrix; the plucks come from the orb */
export function updateSpatial(cameraMatrix: { elements: ArrayLike<number> }, orb: { x: number; y: number; z: number }) {
  const e = engine;
  if (!e || !stateEnabled) return;
  const m = cameraMatrix.elements;
  const l = e.ctx.listener;
  const now = e.ctx.currentTime;
  const set = (param: AudioParam | undefined, v: number) => param?.setTargetAtTime(v, now, 0.03);
  if (l.positionX) {
    set(l.positionX, m[12]);
    set(l.positionY, m[13]);
    set(l.positionZ, m[14]);
    set(l.forwardX, -m[8]);
    set(l.forwardY, -m[9]);
    set(l.forwardZ, -m[10]);
    set(l.upX, m[4]);
    set(l.upY, m[5]);
    set(l.upZ, m[6]);
  } else {
    l.setPosition(m[12], m[13], m[14]);
    l.setOrientation(-m[8], -m[9], -m[10], m[4], m[5], m[6]);
  }
  set(e.panner.positionX, orb.x);
  set(e.panner.positionY, orb.y);
  set(e.panner.positionZ, orb.z);
}

/** Fills `out` (0…1) from the analyser, low frequencies first. Returns false when the sound is off. */
export function readBands(out: Float32Array) {
  const e = engine;
  if (!e || !stateEnabled) return false;
  e.analyser.getByteFrequencyData(e.data);
  // Up to ~9 kHz, log-like spacing, with a tilt that lifts the (naturally quieter) highs
  const bins = e.data.length * 0.38;
  for (let i = 0; i < out.length; i++) {
    const x = i / out.length;
    const a = Math.floor(x ** 1.5 * bins);
    const b = Math.max(a + 1, Math.floor(((i + 1) / out.length) ** 1.5 * bins));
    let sum = 0;
    for (let k = a; k < b; k++) sum += e.data[k];
    out[i] = Math.min(1, (sum / (b - a) / 255) * (0.75 + 1.5 * x));
  }
  return true;
}

/** Number of notes from the orb that have started since the last call (to sync the visuals) */
export function consumeNotes() {
  const e = engine;
  if (!e || !stateEnabled) return 0;
  let n = 0;
  while (pending.length && pending[0] <= e.ctx.currentTime) {
    pending.shift();
    n++;
  }
  return n;
}

/** Short feedback sounds for the mini-game (only when the sound is on) */
export function blip(kind: "parfait" | "bien" | "raté") {
  const e = engine;
  if (!e || !stateEnabled) return;
  const t = e.ctx.currentTime + 0.005;
  if (kind === "raté") {
    const osc = new OscillatorNode(e.ctx, { type: "sawtooth", frequency: 140 });
    const filter = new BiquadFilterNode(e.ctx, { type: "lowpass", frequency: 600 });
    const gain = new GainNode(e.ctx, { gain: 0 });
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.frequency.exponentialRampToValueAtTime(70, t + 0.2);
    osc.connect(filter).connect(gain).connect(e.bus);
    osc.start(t);
    osc.stop(t + 0.25);
    return;
  }
  pluck(e, t, kind === "parfait" ? 880 : 659.25, 0.4, e.bus);
  if (kind === "parfait") pluck(e, t + 0.07, 1318.5, 0.22, e.bus);
}
