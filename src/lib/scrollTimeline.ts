import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { HERO_RIG, stage, type Rig } from "@/components/three/store";

/**
 * Cinematic keyframes. `section` is a section id, `at` the progress through that section
 * (0 = its top reaches the top of the viewport, 1 = the end of its sticky travel).
 * Each keyframe only lists what changes; values carry forward, so every pose is fully defined.
 */
type Keyframe = { section: string; at: number; rig: Partial<Rig>; ease?: string };

export const KEYFRAMES: Keyframe[] = [
  // 1 — Hero: three-quarter view, product on the right, free to drag
  { section: "hero", at: 0, rig: HERO_RIG },

  // 2 — Design: the camera moves in, turns towards a cup, close-up on the cushions, annotations.
  // The product stays in the left part of the frame: the copy sits on the right.
  { section: "design", at: 0, rig: { az: 1.0, el: 0.1, dist: 5.4, tx: 0.3, ty: -0.2, tz: -0.15, side: -0.95, rim: 0.5, halo: 0.1, particles: 0.12, field: 0.12, annot: 0.3, sweep: 0.15, interactive: 0 } },
  { section: "design", at: 0.5, rig: { az: 1.48, el: -0.02, dist: 3.9, tx: -0.55, ty: -0.58, tz: -0.4, side: -1.0, annot: 1, sweep: 0.6 } },
  { section: "design", at: 1, rig: { az: 0.86, el: 0.22, dist: 4.5, tx: 0.62, ty: 0.18, tz: 0, side: -1.0, annot: 1, sweep: 1 } },

  // 3 — Technology: exploded view seen three-quarter (the explode axis stays across the frame,
  // never towards the camera, so the parts and their labels spread out), then reassembly
  { section: "technology", at: 0, rig: { az: 0.95, el: 0.16, dist: 6.3, tx: 0.2, ty: -0.2, side: 0.9, annot: 0, sweep: 0, rim: 0.8, particles: 0.3, field: 0.3, explode: 0 } },
  { section: "technology", at: 0.32, rig: { az: 0.82, el: 0.24, dist: 6.7, tx: 0.38, ty: -0.3, explode: 1, techAnnot: 1, rim: 1.1, particles: 0.55 } },
  { section: "technology", at: 0.66, rig: { az: 0.42, el: 0.3, dist: 7.3, tx: 0.3, ty: -0.25, explode: 1, techAnnot: 1 } },
  { section: "technology", at: 1, rig: { az: 0.05, el: 0.12, dist: 6.4, tx: 0, ty: -0.05, explode: 0, techAnnot: 0, rim: 0.9 } },

  // 4 — Immersion: centred, waves and halo, slow orbit
  { section: "immersion", at: 0, rig: { az: -0.35, el: 0.06, dist: 7, tx: 0, ty: 0.05, side: 0, lift: 0.04, waves: 1, halo: 0.55, bg: 1, particles: 0.85, rim: 1.25, key: 0.85, env: 0.85, field: 0.9 } },
  { section: "immersion", at: 1, rig: { az: 0.35, el: 0.13, dist: 6.6, halo: 0.6 } },

  // 5 — Spatial sound: higher view, circular spectrum behind the product, a source orbiting it
  { section: "sound", at: 0, rig: { az: 0.42, el: 0.3, dist: 8.4, tx: 0, ty: 0.15, side: 0.62, lift: 0.04, waves: 0.15, halo: 0.32, bg: 0.85, particles: 0.5, rim: 1.1, key: 0.9, env: 0.9, field: 1, eq: 1, orb: 1 } },
  { section: "sound", at: 1, rig: { az: 0.58, el: 0.2, dist: 7.9 } },

  // 6 — Atelier: three-quarter view wide enough for the stand, draggable again
  { section: "finishes", at: 0, rig: { az: 0.62, el: 0.12, dist: 7.9, ty: -0.3, side: -0.55, lift: 0, waves: 0, halo: 0.22, bg: 0.15, particles: 0.25, rim: 0.75, key: 1.05, env: 1.05, field: 0.22, eq: 0, orb: 0, stand: 1, interactive: 1 } },
  { section: "finishes", at: 1, rig: {} },

  // 7 — Calibration game: frontal, centred, room for the rings and the controls below
  { section: "game", at: 0, rig: { az: 0, el: 0.05, dist: 9, ty: 0, side: 0, lift: 0.14, halo: 0.3, rim: 1.2, key: 0.85, env: 0.8, particles: 0.35, bg: 0.7, field: 0.75, stand: 0, game: 1, interactive: 0 } },
  { section: "game", at: 1, rig: {} },

  // 8 — Final: frontal three-quarter, the camera pulls back, the halo reveals the silhouette
  { section: "final", at: 0, rig: { az: 0.3, el: 0.08, dist: 7.6, side: 0, lift: 0.12, halo: 1, rim: 1.5, key: 0.62, env: 0.55, particles: 0.45, bg: 0.6, field: 0.55, game: 0 } },
  { section: "final", at: 1, rig: { dist: 8.6, lift: 0.14 } },
];

function resolvePositions(max: number) {
  const vh = window.innerHeight;
  let last = -1;
  return KEYFRAMES.map((k) => {
    const el = document.getElementById(k.section);
    const top = el ? el.getBoundingClientRect().top + window.scrollY : 0;
    const travel = el ? Math.max(0, el.offsetHeight - vh) : 0;
    let p = max > 0 ? (top + k.at * travel) / max : 0;
    p = Math.min(1, Math.max(p, last + 0.0005, 0));
    last = p;
    return p;
  });
}

/** Builds the scroll-scrubbed timeline driving `stage.rig`. Returns a disposer. */
export function buildScrollTimeline() {
  gsap.registerPlugin(ScrollTrigger);
  const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const positions = resolvePositions(max);

  const poses: Rig[] = [];
  KEYFRAMES.reduce<Rig>((prev, k) => {
    const pose = { ...prev, ...k.rig };
    poses.push(pose);
    return pose;
  }, { ...HERO_RIG });

  const tl = gsap.timeline({ paused: true });
  for (let i = 1; i < poses.length; i++) {
    tl.fromTo(
      stage.rig,
      { ...poses[i - 1] },
      { ...poses[i], duration: positions[i] - positions[i - 1], ease: KEYFRAMES[i].ease ?? "power1.inOut", immediateRender: false },
      positions[i - 1]
    );
  }
  tl.to({}, { duration: Math.max(0, 1 - tl.duration()) }, tl.duration());

  const trigger = ScrollTrigger.create({
    start: 0,
    end: "max",
    animation: tl,
    scrub: stage.reducedMotion ? true : 0.9,
  });

  return () => {
    trigger.kill();
    tl.kill();
  };
}
