// "Calibrage" mini-game: rings of sound leave the headphones; press when a ring crosses the target.
// State machine: idle → countdown → playing → over. The 3D scene runs the loop (updateGame in useFrame),
// React only receives a snapshot when something visible changes (score, combo, seconds, phase).

import { pushRipple } from "@/components/three/store";
import { blip } from "./audio";

export type Phase = "idle" | "countdown" | "playing" | "over";
export type Judgement = "parfait" | "bien" | "raté";

export const GAME = {
  /** Ring radii (scene units, around the product) */
  start: 0.3,
  target: 1.22,
  end: 2.1,
  /** Ring speed (units per second): about 1 s from launch to target */
  speed: 0.92,
  perfect: 0.075,
  good: 0.19,
  duration: 30,
  countdown: 3,
};

/** `missed` rings keep travelling outwards, fading, but can no longer be caught */
type Ring = { r: number; alive: boolean; missed: boolean };

export type Snapshot = {
  phase: Phase;
  score: number;
  combo: number;
  best: number;
  seconds: number;
  countdown: number;
  last: { kind: Judgement; id: number } | null;
  accuracy: number;
};

const BEST_KEY = "nova-calibrage-best";
const readBest = () => {
  try {
    return Number(window.localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
};
const writeBest = (value: number) => {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    /* storage unavailable: the best score just isn't kept */
  }
};

export const game = {
  phase: "idle" as Phase,
  clock: 0,
  spawnAt: 0,
  score: 0,
  combo: 0,
  hits: 0,
  attempts: 0,
  /** 0…1 flash of the target ring after a hit */
  flash: 0,
  flashKind: "bien" as Judgement,
  rings: Array.from({ length: 10 }, (): Ring => ({ r: 0, alive: false, missed: false })),
};

let snapshot: Snapshot = { phase: "idle", score: 0, combo: 0, best: 0, seconds: GAME.duration, countdown: GAME.countdown, last: null, accuracy: 0 };
let judgementId = 0;
const listeners = new Set<() => void>();

function emit(patch: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...patch };
  listeners.forEach((l) => l());
}

export const subscribeGame = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const getGameSnapshot = () => snapshot;
export const getServerGameSnapshot = () => snapshot;

export function loadBest() {
  emit({ best: readBest() });
}

export function startGame() {
  Object.assign(game, { phase: "countdown", clock: 0, spawnAt: 0, score: 0, combo: 0, hits: 0, attempts: 0, flash: 0 });
  game.rings.forEach((ring) => (ring.alive = false));
  emit({ phase: "countdown", score: 0, combo: 0, seconds: GAME.duration, countdown: GAME.countdown, last: null, accuracy: 0 });
}

/** Leaves the game (scrolling away, Escape). A finished round keeps its result on screen. */
export function stopGame() {
  if (game.phase === "idle" || game.phase === "over") return;
  game.phase = "idle";
  game.rings.forEach((ring) => (ring.alive = false));
  emit({ phase: "idle" });
}

function finish() {
  game.phase = "over";
  game.rings.forEach((ring) => (ring.alive = false));
  const best = Math.max(snapshot.best, game.score);
  if (best > snapshot.best) writeBest(best);
  emit({ phase: "over", best, seconds: 0, accuracy: game.attempts ? Math.round((game.hits / game.attempts) * 100) : 0 });
}

function judge(kind: Judgement) {
  judgementId += 1;
  game.attempts += 1;
  if (kind === "raté") {
    game.combo = 0;
  } else {
    game.hits += 1;
    game.combo += 1;
    game.score += (kind === "parfait" ? 100 : 50) * (1 + Math.floor(game.combo / 5));
    game.flash = 1;
    game.flashKind = kind;
    pushRipple(0, 0, kind === "parfait" ? 1.4 : 0.9);
  }
  blip(kind);
  emit({ score: game.score, combo: game.combo, last: { kind, id: judgementId } });
}

/** The single input action of the game (Space, Enter, tap on the button or on the scene) */
export function hit(): Judgement | null {
  if (game.phase !== "playing") return null;
  let best: Ring | null = null;
  let gap = Infinity;
  for (const ring of game.rings) {
    if (!ring.alive || ring.missed) continue;
    const d = Math.abs(ring.r - GAME.target);
    if (d < gap) {
      gap = d;
      best = ring;
    }
  }
  const kind: Judgement = best && gap <= GAME.perfect ? "parfait" : best && gap <= GAME.good ? "bien" : "raté";
  if (best && kind !== "raté") best.alive = false;
  judge(kind);
  return kind;
}

/** Advances the game by dt seconds (clamped, so a background tab never fast-forwards the round) */
export function updateGame(delta: number) {
  const dt = Math.min(delta, 0.1);
  game.flash = Math.max(0, game.flash - dt * 2.5);
  if (game.phase === "countdown") {
    game.clock += dt;
    const left = Math.max(0, Math.ceil(GAME.countdown - game.clock));
    if (left !== snapshot.countdown) emit({ countdown: left });
    if (game.clock >= GAME.countdown) {
      game.phase = "playing";
      game.clock = 0;
      game.spawnAt = 0.2;
      emit({ phase: "playing" });
    }
    return;
  }
  if (game.phase !== "playing") return;

  game.clock += dt;
  const progress = game.clock / GAME.duration;

  // Spawn: one ring every 1.05 s at first, every 0.55 s at the end
  if (game.clock >= game.spawnAt && progress < 0.97) {
    const free = game.rings.find((ring) => !ring.alive);
    if (free) {
      free.alive = true;
      free.missed = false;
      free.r = GAME.start;
    }
    game.spawnAt = game.clock + 1.05 - 0.5 * progress + (Math.random() - 0.5) * 0.12;
  }

  // Move rings; a ring that passes the window without being caught is a miss
  for (const ring of game.rings) {
    if (!ring.alive) continue;
    const before = ring.r;
    ring.r += GAME.speed * dt;
    if (!ring.missed && before <= GAME.target + GAME.good && ring.r > GAME.target + GAME.good) {
      ring.missed = true;
      judge("raté");
    }
    if (ring.r > GAME.end) ring.alive = false;
  }

  const seconds = Math.max(0, Math.ceil(GAME.duration - game.clock));
  if (seconds !== snapshot.seconds) emit({ seconds });
  if (game.clock >= GAME.duration) finish();
}
