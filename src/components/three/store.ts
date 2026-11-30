// Mutable state shared by the DOM (GSAP, buttons) and the WebGL scene (useFrame).
// Nothing here triggers React renders: GSAP tweens the `rig` object, the scene reads it every frame.

export type Finish = "graphite" | "silver" | "copper" | "obsidian" | "sable";
export type Pads = "noir" | "gris" | "creme";
export type SoundProfile = "studio" | "basses" | "voix";

/** Every value the scroll timeline animates. Keyframes are complete snapshots of this shape. */
export type Rig = {
  /** Camera orbit around the target: azimuth (rad, 0 = front), elevation (rad), distance */
  az: number;
  el: number;
  dist: number;
  /** Look-at target in model space */
  tx: number;
  ty: number;
  tz: number;
  /** Screen placement of the product: side −1 (left) … 1 (right), lift (vertical shift, 0 … 0.3) */
  side: number;
  lift: number;
  /** Product orientation */
  rx: number;
  ry: number;
  rz: number;
  /** 0 = assembled, 1 = fully exploded */
  explode: number;
  /** Lighting multipliers */
  key: number;
  rim: number;
  env: number;
  sweep: number;
  /** Atmosphere */
  halo: number;
  waves: number;
  particles: number;
  bg: number;
  /** Wave field on the floor (shader points) */
  field: number;
  /** Spatial sound chapter: circular spectrum and orbiting sound source */
  eq: number;
  orb: number;
  /** Calibration mini-game rings */
  game: number;
  /** NOVA Dock stand (Atelier chapter) */
  stand: number;
  /** Overlays */
  annot: number;
  techAnnot: number;
  /** 1 when the visitor may drag the product without fighting a cinematic move */
  interactive: number;
};

export const RIG_KEYS = [
  "az", "el", "dist", "tx", "ty", "tz", "side", "lift", "rx", "ry", "rz",
  "explode", "key", "rim", "env", "sweep", "halo", "waves", "particles", "bg",
  "field", "eq", "orb", "game", "stand",
  "annot", "techAnnot", "interactive",
] as const satisfies ReadonlyArray<keyof Rig>;

export const HERO_RIG: Rig = {
  az: 0.62, el: 0.14, dist: 6.4, tx: 0, ty: 0.05, tz: 0,
  side: 0.62, lift: 0, rx: 0, ry: 0, rz: 0,
  explode: 0, key: 1, rim: 0.7, env: 1, sweep: 0,
  halo: 0.18, waves: 0, particles: 0.25, bg: 0,
  field: 0.45, eq: 0, orb: 0, game: 0, stand: 0,
  annot: 0, techAnnot: 0, interactive: 1,
};

export const EQ_BANDS = 48;
export const ENGRAVING_MAX = 12;

export const stage = {
  rig: { ...HERO_RIG } as Rig,
  /** Time-based intro, added on top of the scroll rig (0 → 1 = played) */
  intro: { reveal: 0, spin: -1.1, dolly: 2.4, sweep: 0 },
  finish: "graphite" as Finish,
  pads: "noir" as Pads,
  /** Engraved text on the outer plates ("" = none) */
  engraving: "",
  /** Incremented when the engraving text changes, so the texture is redrawn once */
  engravingVersion: 0,
  /** The visitor can hide the NOVA Dock stand in the Atelier */
  showDock: true,
  /** While the engraving field has focus, the camera moves in on the right plate */
  focusPlate: false,
  /** Incremented on each finish change: the product makes one smooth turn */
  finishTurns: 0,
  immersion: false,
  reducedMotion: false,
  lowPower: false,
  /** Mouse position in normalised device coordinates, and when it last moved (seconds, performance clock) */
  pointer: { x: 0, y: 0, moved: -10 },
  /** Audio analysis written by the sound engine (or a synthetic signal when the sound is off) */
  audio: {
    enabled: false,
    profile: "studio" as SoundProfile,
    level: 0,
    bands: new Float32Array(EQ_BANDS),
  },
  /** Position of the orbiting sound source (world space), read by the audio panner */
  orb: { x: 2, y: 0.2, z: 0 },
  /** Ripples requested on the floor field (world X/Z, strength), drained by the field every frame */
  ripples: [] as Array<{ x: number; z: number; s: number }>,
  /** Renders one clean frame and returns it as a PNG data URL (set by the scene) */
  capture: null as null | (() => string | null),
  /** DOM nodes the scene writes to directly (no React state) */
  dom: {
    backdrop: null as HTMLElement | null,
    dragHint: null as HTMLElement | null,
  },
};

export function setFinish(finish: Finish) {
  if (stage.finish === finish) return;
  stage.finish = finish;
  stage.finishTurns += 1;
}

export function setPads(pads: Pads) {
  stage.pads = pads;
}

/** Keeps letters (accents included), digits and a few separators, uppercased, at most ENGRAVING_MAX chars */
export function cleanEngraving(text: string) {
  return text
    .toUpperCase()
    .replace(/[^A-Z0-9À-ÖØ-ÞŒ .\-&'·]/g, "")
    .replace(/\s+/g, " ")
    .slice(0, ENGRAVING_MAX);
}

export function setEngraving(text: string) {
  const clean = cleanEngraving(text).trim();
  if (clean === stage.engraving) return;
  stage.engraving = clean;
  stage.engravingVersion += 1;
}

export function setShowDock(value: boolean) {
  stage.showDock = value;
}

export function setFocusPlate(value: boolean) {
  stage.focusPlate = value;
}

export function setImmersion(value: boolean) {
  stage.immersion = value;
}

export function pushRipple(x: number, z: number, s = 1) {
  if (stage.ripples.length < 8) stage.ripples.push({ x, z, s });
}
